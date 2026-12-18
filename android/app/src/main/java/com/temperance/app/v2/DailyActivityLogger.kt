package com.temperance.app.v2

import android.content.Context
import android.util.Log
import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import com.temperance.app.data.WebSyncClient
import com.temperance.app.service.TemperanceAccessibilityService
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.File
import java.net.URI
import java.time.Instant

/**
 * Temperance v2 — Persistent Offline-Safe Daily Activity Logger & Sync Coordinator (Android).
 *
 * Key properties:
 *   1. Persists queued events to `filesDir/v2_event_queue.jsonl` (up to 5,000 events)
 *      so logging continues uninterrupted while Wi-Fi/cellular is off AND survives
 *      app restarts or reboots until connectivity returns.
 *   2. Tracks screen dwell time (`duration_sec`) between consecutive snapshots so the
 *      AI can clearly distinguish brief 1–3s feed scroll-past from intentional dwelling.
 *   3. Runs smart periodic ML Kit OCR (`ocr_snapshot`) on sparse views without saving
 *      or uploading any screenshot.
 *   4. Drains buffered batches (250 events/batch) to `POST /api/v2/ingest` once online
 *      and deletes uploaded entries from local disk immediately.
 */
class DailyActivityLogger(
    private val webSync: WebSyncClient,
    context: Context? = null,
) {
    private val lock = Mutex()
    private val buffer = mutableListOf<MutableMap<String, Any?>>()
    private val queueFile: File? = context?.let { File(it.filesDir, QUEUE_FILENAME) }

    private val moshi: Moshi = Moshi.Builder()
        .add(KotlinJsonAdapterFactory())
        .build()

    private val mapAdapter = moshi.adapter<Map<String, Any?>>(
        Types.newParameterizedType(Map::class.java, String::class.java, Any::class.java),
    )

    private var lastSignature: String = ""
    private var lastEventMs: Long = 0L
    private var lastOcrMs: Long = 0L
    private val lastSecureFlagAlertMs = mutableMapOf<String, Long>()

    val isStoppedByUser: Boolean
        get() = webSync.isStoppedByUser

    @Volatile
    var lastSyncMs: Long = 0L
        private set

    @Volatile
    var queuedCount: Int = 0
        private set

    private val _queuedCountFlow = MutableStateFlow(0)
    val queuedCountFlow: StateFlow<Int> = _queuedCountFlow.asStateFlow()

    private val _lastSyncMsFlow = MutableStateFlow(0L)
    val lastSyncMsFlow: StateFlow<Long> = _lastSyncMsFlow.asStateFlow()

    private val sensitivePackages = setOf(
        "com.x8bit.bitwarden", "com.onepassword.android", "com.lastpass.lpandroid",
        "com.dashlane", "keepass2android.keepass2android",
        "com.chase.sig.android", "com.infonow.bofa", "com.wf.wellsfargomobile",
        "com.konylabs.capitalone", "com.paypal.android.p2pmobile", "com.venmo",
    )

    init {
        if (webSync.isLinked()) {
            loadQueueFromDisk()
        } else {
            // Never retain or log pre-link activity before the user links an account
            try { queueFile?.delete() } catch (_: Exception) {}
        }
    }

    suspend fun clearQueue() {
        lock.withLock {
            buffer.clear()
            queuedCount = 0
            _queuedCountFlow.value = 0
            persistQueueLocked()
        }
    }

    suspend fun recordAccessibilitySnapshot(snapshot: TemperanceAccessibilityService.ContentSnapshot) {
        if (!webSync.isLinked() || isStoppedByUser) return
        val now = System.currentTimeMillis()
        val pkg = snapshot.packageName
        val pkgLower = pkg.lowercase()
        // Respect user-configured app exemptions synced from /api/v2/exemptions (exact package match only)
        if (pkgLower in webSync.cachedExemptPackages) {
            return
        }
        val url = snapshot.url?.trim()?.take(400)
        val domain = extractDomain(url)

        val sensitive = pkg in sensitivePackages || PiiScrubber.isSensitiveDomain(domain)
        val scrubOn = webSync.piiScrubbingEnabled
        val pTerms = webSync.personalRedactionTerms
        val rawSample = if (sensitive) "" else snapshot.visibleText
            .replace(Regex("\\s+"), " ")
            .trim()
            .take(400)
        val textSample = PiiScrubber.scrubText(rawSample, pTerms, scrubOn) ?: ""
        val cleanUrl = PiiScrubber.scrubUrl(url, pTerms, scrubOn)

        val sig = "$pkg|${cleanUrl ?: ""}|${textSample.take(80)}"
        val elapsedSec = if (lastEventMs > 0L) {
            ((now - lastEventMs) / 1000L).coerceIn(0L, MAX_DWELL_DELTA_SEC).toInt()
        } else {
            0
        }

        if (sig == lastSignature && (now - lastEventMs) < DEDUP_WINDOW_MS) {
            // User is still dwelling on the same screen/item — accumulate dwell duration
            if (elapsedSec > 0) {
                lock.withLock {
                    buffer.lastOrNull()?.let { prev ->
                        val cur = (prev["duration_sec"] as? Number)?.toInt() ?: 0
                        prev["duration_sec"] = (cur + elapsedSec).coerceAtMost(3600)
                        persistQueueLocked()
                    }
                }
                lastEventMs = now
            }
            return
        }

        // Before recording the new screen, finalize dwell duration on the previous screen
        if (elapsedSec > 0) {
            lock.withLock {
                buffer.lastOrNull()?.let { prev ->
                    val cur = (prev["duration_sec"] as? Number)?.toInt() ?: 0
                    if (cur <= 1) {
                        prev["duration_sec"] = elapsedSec.coerceAtMost(3600)
                        persistQueueLocked()
                    }
                }
            }
        }

        lastSignature = sig
        lastEventMs = now

        val eventType = if (!cleanUrl.isNullOrBlank()) "page_visit" else "app_session"
        enqueue(
            mutableMapOf(
                "timestamp" to Instant.now().toString(),
                "event_type" to eventType,
                "app_name" to pkg,
                "domain" to domain,
                "title" to (domain ?: pkg),
                "url" to cleanUrl,
                "snippet" to textSample.ifBlank { null },
                "duration_sec" to 1,
            )
        )
        Log.i(TAG, "Captured $eventType app=$pkg domain=${domain ?: "-"} textLen=${textSample.length} queued=$queuedCount")

        // If accessibility text is sparse (opaque media/WebView/canvas app), run
        // on-device ML Kit OCR on a battery-friendly cooldown (25s).
        if (!sensitive && textSample.length < 40 && (now - lastOcrMs) >= OCR_COOLDOWN_MS) {
            lastOcrMs = now
            val ocrOutcome = ScreenTextOcrExtractor.captureAndExtractResult()
            if (ocrOutcome.secureWindowBlocked && isBrowserPackage(pkgLower)) {
                val prevAlert = lastSecureFlagAlertMs[pkgLower] ?: 0L
                if (now - prevAlert >= SECURE_FLAG_ALERT_COOLDOWN_MS) {
                    lastSecureFlagAlertMs[pkgLower] = now
                    recordSystemOrIntegrityEvent(
                        eventType = "integrity_event",
                        appName = pkg,
                        title = "Private/Incognito browser screen detected ($pkg)",
                        snippet = "Android FLAG_SECURE blocked screen capture inside browser package '$pkg' (typically Incognito / Private browsing mode).",
                    )
                }
            } else {
                val ocrText = PiiScrubber.scrubText(ocrOutcome.text, pTerms, scrubOn)
                if (!ocrText.isNullOrBlank()) {
                    enqueue(
                        mutableMapOf(
                            "timestamp" to Instant.now().toString(),
                            "event_type" to "ocr_snapshot",
                            "app_name" to pkg,
                            "domain" to domain,
                            "title" to "On-screen text ($pkg)",
                            "snippet" to ocrText,
                            "duration_sec" to 1,
                        )
                    )
                    Log.i(TAG, "Captured ocr_snapshot app=$pkg ocrLen=${ocrText.length} queued=$queuedCount")
                }
            }
        }
    }

    suspend fun recordSystemOrIntegrityEvent(
        eventType: String,
        appName: String,
        title: String,
        snippet: String,
    ) {
        if (!webSync.isLinked()) return
        enqueue(
            mutableMapOf(
                "timestamp" to Instant.now().toString(),
                "event_type" to eventType,
                "app_name" to appName,
                "title" to title,
                "snippet" to snippet.take(600),
                "duration_sec" to 0,
            )
        )
    }

    /** Voluntarily stop logging — immediately alerts the partner via `/api/v2/logging-state`. */
    suspend fun stopLoggingByUser(reason: String = ""): Boolean {
        webSync.isStoppedByUser = true
        return webSync.reportLoggingState("stop_by_user", reason)
    }

    /** Resume logging and notify partner. */
    suspend fun resumeLogging(): Boolean {
        webSync.isStoppedByUser = false
        return webSync.reportLoggingState("resume", "")
    }

    /**
     * Drains queued events to `/api/v2/ingest` in batches of 250 so multi-day
     * offline backlogs upload cleanly the moment connectivity returns.
     */
    suspend fun flushToServer(): Int {
        if (isStoppedByUser) return 0
        var totalUploaded = 0

        for (batchIdx in 0 until MAX_BATCHES_PER_FLUSH) {
            val batch: List<Map<String, Any?>> = lock.withLock {
                if (buffer.isEmpty()) emptyList()
                else buffer.take(UPLOAD_BATCH_SIZE).map { it.toMap() }
            }
            if (batchIdx > 0 && batch.isEmpty()) break

            val ok = webSync.ingestV2Events(batch)
            if (!ok) {
                // Offline or transient error — keep events safely persisted on disk
                break
            }

            lastSyncMs = System.currentTimeMillis()
            _lastSyncMsFlow.value = lastSyncMs

            if (batch.isNotEmpty()) {
                lock.withLock {
                    repeat(minOf(batch.size, buffer.size)) { buffer.removeAt(0) }
                    queuedCount = buffer.size
                    _queuedCountFlow.value = queuedCount
                    persistQueueLocked()
                }
                totalUploaded += batch.size
                Log.i(TAG, "Flushed ${batch.size} v2 events to Temperance webapp (remaining=$queuedCount)")
            }
            if (batch.size < UPLOAD_BATCH_SIZE) break
        }
        return totalUploaded
    }

    private suspend fun enqueue(event: MutableMap<String, Any?>) {
        lock.withLock {
            if (buffer.size >= MAX_BUFFER_SIZE) {
                buffer.removeAt(0)
            }
            buffer.add(event)
            queuedCount = buffer.size
            _queuedCountFlow.value = queuedCount
            persistQueueLocked()
        }
    }

    private fun loadQueueFromDisk() {
        val f = queueFile ?: return
        if (!f.exists()) return
        try {
            val loaded = mutableListOf<MutableMap<String, Any?>>()
            f.forEachLine { line ->
                val trimmed = line.trim()
                if (trimmed.isNotEmpty()) {
                    try {
                        val parsed = mapAdapter.fromJson(trimmed)
                        if (parsed != null) loaded.add(parsed.toMutableMap())
                    } catch (_: Exception) {}
                }
            }
            val keep = if (loaded.size > MAX_BUFFER_SIZE) loaded.takeLast(MAX_BUFFER_SIZE) else loaded
            buffer.addAll(keep)
            queuedCount = buffer.size
            _queuedCountFlow.value = queuedCount
            if (buffer.isNotEmpty()) {
                Log.i(TAG, "Restored ${buffer.size} offline-queued v2 event(s) from disk")
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to restore offline event queue", e)
        }
    }

    private fun persistQueueLocked() {
        val f = queueFile ?: return
        try {
            if (buffer.isEmpty()) {
                if (f.exists()) f.delete()
                return
            }
            val tmp = File(f.parentFile, "$QUEUE_FILENAME.tmp")
            tmp.bufferedWriter().use { w ->
                for (ev in buffer) {
                    w.write(mapAdapter.toJson(ev))
                    w.newLine()
                }
            }
            if (!tmp.renameTo(f)) {
                tmp.copyTo(f, overwrite = true)
                tmp.delete()
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to persist offline event queue", e)
        }
    }

    private fun extractDomain(rawUrl: String?): String? {
        if (rawUrl.isNullOrBlank()) return null
        return try {
            val normalized = if (rawUrl.startsWith("http")) rawUrl else "https://$rawUrl"
            URI(normalized).host?.removePrefix("www.")?.lowercase()
        } catch (_: Exception) {
            null
        }
    }

    private fun isBrowserPackage(pkgLower: String): Boolean =
        BROWSER_PKG_KEYWORDS.any { pkgLower.contains(it) }

    companion object {
        private const val TAG = "DailyActivityLogger"
        private const val QUEUE_FILENAME = "v2_event_queue.jsonl"
        private const val DEDUP_WINDOW_MS = 12_000L
        private const val MAX_DWELL_DELTA_SEC = 180L
        private const val OCR_COOLDOWN_MS = 25_000L
        private const val SECURE_FLAG_ALERT_COOLDOWN_MS = 5 * 60 * 1000L
        private const val MAX_BUFFER_SIZE = 5_000
        private const val UPLOAD_BATCH_SIZE = 250
        private const val MAX_BATCHES_PER_FLUSH = 20
        private val BROWSER_PKG_KEYWORDS = listOf(
            "chrome", "brave", "firefox", "mozilla", "edge", "opera", "vivaldi",
            "duckduckgo", "torbrowser", "browser", "sbrowser", "kiwibrowser", "focus",
        )
    }
}
