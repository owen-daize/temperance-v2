package com.temperance.app.service

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.os.Build
import android.util.Log
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import com.temperance.app.TemperanceApplication
import com.temperance.app.data.ConfigRepository
import com.temperance.app.data.EventRow
import com.temperance.app.data.WebSyncClient
import com.temperance.app.v2.DailyActivityLogger
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.launch

/**
 * The Android equivalent of the desktop browser extension.
 *
 * Desktop extension: scrapes DOM text of the active tab → sends to
 * ai_provider.classify(). On Android the same role is filled by this
 * AccessibilityService, which gets a stream of window-content events
 * for every app, not just browsers.
 *
 * This file only *produces* signals — classification + blocking is done
 * in TemperanceMonitorService which consumes [events] below. Keeping the
 * service itself lean matters because it runs on every window update and
 * must not block the UI thread.
 */
class TemperanceAccessibilityService : AccessibilityService() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private lateinit var config: ConfigRepository

    override fun onServiceConnected() {
        super.onServiceConnected()
        config = TemperanceApplication.instance.config
        current = this
        Log.i(TAG, "Temperance accessibility service connected")

        // An active AccessibilityService is explicitly exempt from Android 12+ background FGS
        // start restrictions — ensure TemperanceMonitorService is alive right away.
        if (!TemperanceMonitorService.isRunning) {
            try {
                val svc = Intent(this, TemperanceMonitorService::class.java)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    startForegroundService(svc)
                } else {
                    startService(svc)
                }
            } catch (e: Exception) {
                Log.w(TAG, "Could not start monitor service from accessibility connect: ${e.message}")
            }
        }
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        event ?: return

        val pkg = event.packageName?.toString() ?: return

        // Ignore ourselves + system UI + launcher to avoid feedback loops.
        if (pkg == packageName) return
        if (pkg in IGNORED_PACKAGES) return

        // Only care about signals that indicate new/changed user-visible content.
        val interesting = when (event.eventType) {
            AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED,
            AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED,
            AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED,
            AccessibilityEvent.TYPE_VIEW_CLICKED -> true
            else -> false
        }
        if (!interesting) return

        // Fast-path: emit app switch immediately so the monitor can check
        // package-level blocks (social media, banned apps) without waiting
        // for content to load.
        if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
            _appSwitch.tryEmit(pkg)
        }

        scope.launch {
            val snapshot = buildSnapshot(pkg)
            _events.tryEmit(snapshot)
        }
    }

    /**
     * Walk the active window's node tree and collect text + URL.
     *
     * Special-case browsers: Chrome/Brave/Edge/Vivaldi/Opera expose the
     * URL as an EditText with resource-id matching "url_bar" or the view
     * id being an address bar. Firefox uses "mozac_browser_toolbar_url_view".
     */
    private fun buildSnapshot(pkg: String): ContentSnapshot {
        val root = rootInActiveWindow ?: return ContentSnapshot(pkg, null, "")
        val textBuf = StringBuilder(4096)
        var url: String? = null

        try {
            walkTree(root) { node ->
                if (url == null) {
                    val viewId = node.viewIdResourceName
                    if (viewId != null && URL_BAR_VIEW_IDS.any { viewId.endsWith(it) }) {
                        val t = (node.text ?: node.contentDescription)?.toString()
                        if (!t.isNullOrBlank()) url = t
                    }
                }
                val t = (node.text ?: node.contentDescription)?.toString()
                if (!t.isNullOrBlank() && textBuf.length < 8000) {
                    textBuf.append(t).append('\n')
                }
            }
        } finally {
            root.recycle()
        }

        return ContentSnapshot(pkg, url, textBuf.toString().trim())
    }

    private inline fun walkTree(root: AccessibilityNodeInfo, visit: (AccessibilityNodeInfo) -> Unit) {
        val stack = ArrayDeque<AccessibilityNodeInfo>()
        stack.addLast(root)
        // Don't recycle root here — caller owns it.
        var steps = 0
        while (stack.isNotEmpty() && steps < MAX_NODES) {
            val node = stack.removeLast()
            visit(node)
            for (i in 0 until node.childCount) {
                node.getChild(i)?.let { stack.addLast(it) }
            }
            steps++
        }
    }

    override fun onInterrupt() {
        Log.w(TAG, "Temperance accessibility service interrupted")
    }

    override fun onUnbind(intent: Intent?): Boolean {
        Log.w(TAG, "Temperance accessibility service unbound by system/user")
        recordDisconnectEvent()
        current = null
        return super.onUnbind(intent)
    }

    override fun onDestroy() {
        super.onDestroy()
        (scope.coroutineContext[Job])?.cancel()
        current = null
    }

    private fun recordDisconnectEvent() {
        val app = applicationContext as? TemperanceApplication ?: return
        val webSync = WebSyncClient(app.config)
        if (!webSync.isLinked() || app.config.v2StoppedByUser) return
        CoroutineScope(Dispatchers.IO).launch {
            runCatching {
                val logger = TemperanceMonitorService.currentLogger
                    ?: DailyActivityLogger(webSync, applicationContext)
                logger.recordSystemOrIntegrityEvent(
                    eventType = "integrity_event",
                    appName = "temperance-android",
                    title = "Accessibility Service disconnected",
                    snippet = "Temperance Accessibility Service was unbound/disabled on Android.",
                )
            }
        }
    }

    /**
     * External callers (block overlay, package-event receiver, etc.) may
     * want to perform global actions on behalf of the accessibility service.
     */
    fun performBack(): Boolean = performGlobalAction(GLOBAL_ACTION_BACK)
    fun performHome(): Boolean = performGlobalAction(GLOBAL_ACTION_HOME)

    data class ContentSnapshot(
        val packageName: String,
        val url: String?,
        val visibleText: String,
    )

    companion object {
        private const val TAG = "TemperanceA11y"
        private const val MAX_NODES = 400

        /** Don't feedback-loop on system UI or the user's home launcher. */
        private val IGNORED_PACKAGES = setOf(
            "com.android.systemui",
            "android",
            "com.google.android.apps.nexuslauncher",
            "com.sec.android.app.launcher",
            "com.miui.home",
            "com.oneplus.launcher",
        )

        /** Best-effort URL-bar view IDs across major Chromium browsers, Firefox, DuckDuckGo, and Opera. */
        private val URL_BAR_VIEW_IDS = listOf(
            "url_bar",
            "location_bar_edit_text",
            "urlbar",
            "mozac_browser_toolbar_url_view",
            "edit_url",
            "omnibarTextInput",
            "url_field",
        )

        /**
         * Hot stream consumed by TemperanceMonitorService. replay=0 so stale
         * snapshots aren't re-analyzed when the monitor reconnects.
         */
        private val _events = MutableSharedFlow<ContentSnapshot>(
            replay = 0,
            extraBufferCapacity = 16,
            onBufferOverflow = BufferOverflow.DROP_OLDEST,
        )
        val events = _events.asSharedFlow()

        /**
         * Fast-path stream for app switches (TYPE_WINDOW_STATE_CHANGED only).
         * Emits the package name immediately so the monitor can block banned
         * apps by package name without waiting for text or URL to load.
         */
        private val _appSwitch = MutableSharedFlow<String>(
            replay = 0,
            extraBufferCapacity = 4,
            onBufferOverflow = BufferOverflow.DROP_OLDEST,
        )
        val appSwitch = _appSwitch.asSharedFlow()

        /** Reference to the live instance so other components can trigger back/home. */
        @Volatile
        var current: TemperanceAccessibilityService? = null
            private set
    }
}
