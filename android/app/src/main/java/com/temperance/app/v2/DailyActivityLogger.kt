package com.temperance.app.v2

import android.util.Log
import com.temperance.app.data.WebSyncClient
import com.temperance.app.service.TemperanceAccessibilityService
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.net.URI
import java.time.Instant

/**
 * Temperance v2 — Passive Daily Activity Buffer & Sync Coordinator (Android).
 *
 * Replaces per-screen live AI calls, block overlays, and keyword loops with:
 *   1. Deduplicated buffering of Accessibility snapshots (app + URL + compact text).
 *   2. Smart periodic ML Kit OCR extraction (`ocr_snapshot`) when a screen has
 *      sparse accessibility text (images, video players, custom WebViews).
 *   3. System/integrity logging (app installs, voluntary stop, permission revocations).
 *   4. Batch upload every ~5 minutes to `POST /api/v2/ingest` — clearing uploaded
 *      events immediately from device memory.
 */
class DailyActivityLogger(
    private val webSync: WebSyncClient,
) {
    private val lock = Mutex()
    private val buffer = mutableListOf<Map<String, Any?>>()

    private var lastSignature: String = ""
    private var lastEventMs: Long = 0L
    private var lastOcrMs: Long = 0L

    @Volatile
    var isStoppedByUser: Boolean = false
        private set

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

    suspend fun recordAccessibilitySnapshot(snapshot: TemperanceAccessibilityService.ContentSnapshot) {
        if (isStoppedByUser) return
        val now = System.currentTimeMillis()
        val pkg = snapshot.packageName
        val pkgLower = pkg.lowercase()
        // Respect user-configured app exemptions synced from /api/v2/exemptions (partner already notified)
        if (webSync.cachedExemptPackages.any { ex -> pkgLower == ex || (ex.length >= 4 && pkgLower.contains(ex)) }) {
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
        if (sig == lastSignature && (now - lastEventMs) < DEDUP_WINDOW_MS) {
            return
        }
        lastSignature = sig
        lastEventMs = now

        val eventType = if (!cleanUrl.isNullOrBlank()) "page_visit" else "app_session"
        enqueue(
            mapOf(
                "timestamp" to Instant.now().toString(),
                "event_type" to eventType,
                "app_name" to pkg,
                "domain" to domain,
                "title" to (domain ?: pkg),
                "url" to cleanUrl,
                "snippet" to textSample.ifBlank { null },
                "duration_sec" to 0,
            )
        )
        Log.i(TAG, "Captured $eventType app=$pkg domain=${domain ?: "-"} textLen=${textSample.length} queued=$queuedCount")

        // If accessibility text is sparse (opaque media/WebView/canvas app), run
        // on-device ML Kit OCR on a battery-friendly cooldown (25s).
        if (!sensitive && textSample.length < 40 && (now - lastOcrMs) >= OCR_COOLDOWN_MS) {
            lastOcrMs = now
            val rawOcr = ScreenTextOcrExtractor.captureAndExtractText()
            val ocrText = PiiScrubber.scrubText(rawOcr, pTerms, scrubOn)
            if (!ocrText.isNullOrBlank()) {
                enqueue(
                    mapOf(
                        "timestamp" to Instant.now().toString(),
                        "event_type" to "ocr_snapshot",
                        "app_name" to pkg,
                        "domain" to domain,
                        "title" to "On-screen text ($pkg)",
                        "snippet" to ocrText,
                        "duration_sec" to 0,
                    )
                )
                Log.i(TAG, "Captured ocr_snapshot app=$pkg ocrLen=${ocrText.length} queued=$queuedCount")
            }
        }
    }

    suspend fun recordSystemOrIntegrityEvent(
        eventType: String,
        appName: String,
        title: String,
        snippet: String,
    ) {
        enqueue(
            mapOf(
                "timestamp" to Instant.now().toString(),
                "event_type" to eventType,
                "app_name" to appName,
                "title" to title,
                "snippet" to snippet.take(600),
            )
        )
    }

    /** Voluntarily stop logging — immediately alerts the partner via `/api/v2/logging-state`. */
    suspend fun stopLoggingByUser(reason: String = ""): Boolean {
        isStoppedByUser = true
        return webSync.reportLoggingState("stop_by_user", reason)
    }

    /** Resume logging and notify partner. */
    suspend fun resumeLogging(): Boolean {
        isStoppedByUser = false
        return webSync.reportLoggingState("resume", "")
    }

    suspend fun flushToServer(): Int {
        if (isStoppedByUser) return 0
        val batch: List<Map<String, Any?>> = lock.withLock {
            if (buffer.isEmpty()) emptyList() else buffer.toList()
        }
        val ok = webSync.ingestV2Events(batch)
        if (ok) {
            lastSyncMs = System.currentTimeMillis()
            _lastSyncMsFlow.value = lastSyncMs
            if (batch.isNotEmpty()) {
                lock.withLock {
                    repeat(minOf(batch.size, buffer.size)) { buffer.removeAt(0) }
                    queuedCount = buffer.size
                    _queuedCountFlow.value = queuedCount
                }
                Log.i(TAG, "Flushed ${batch.size} v2 events to Temperance webapp")
                return batch.size
            }
        }
        return 0
    }

    private suspend fun enqueue(event: Map<String, Any?>) {
        lock.withLock {
            if (buffer.size >= MAX_BUFFER_SIZE) {
                buffer.removeAt(0)
            }
            buffer.add(event)
            queuedCount = buffer.size
            _queuedCountFlow.value = queuedCount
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

    companion object {
        private const val TAG = "DailyActivityLogger"
        private const val DEDUP_WINDOW_MS = 12_000L
        private const val OCR_COOLDOWN_MS = 25_000L
        private const val MAX_BUFFER_SIZE = 400
    }
}
