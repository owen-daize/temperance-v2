package com.temperance.app.service

import android.app.Notification
import android.app.PendingIntent
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleService
import androidx.lifecycle.lifecycleScope
import com.temperance.app.R
import com.temperance.app.TemperanceApplication
import com.temperance.app.data.ConfigRepository
import com.temperance.app.data.WebSyncClient
import com.temperance.app.receivers.PackageEventReceiver
import com.temperance.app.ui.MainActivity
import com.temperance.app.v2.DailyActivityLogger
import com.temperance.shared.update.AppUpdater
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.launchIn
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.launch

/**
 * Temperance v2 — Lightweight Foreground Daily Activity Logger Service (Android).
 *
 * Replaces real-time AI blocking, keyword scans, and block overlays with:
 *   1. Passive collection of Accessibility snapshots (visible text + browser URL bars).
 *   2. On-device ML Kit OCR extraction on sparse/opaque media screens (zero images uploaded).
 *   3. Periodic batch upload every 5 minutes to `POST /api/v2/ingest`.
 *   4. Integrity monitoring (accessibility disconnect detection + voluntary user stop alerts).
 */
class TemperanceMonitorService : LifecycleService() {

    private lateinit var config: ConfigRepository
    private lateinit var webSync: WebSyncClient
    private lateinit var logger: DailyActivityLogger
    private lateinit var appUpdater: AppUpdater
    private var packageEventReceiver: PackageEventReceiver? = null

    override fun onCreate() {
        super.onCreate()
        val app = TemperanceApplication.instance
        config = app.config
        webSync = WebSyncClient(config)
        logger = DailyActivityLogger(webSync, applicationContext)
        currentLogger = logger
        isRunning = true
        appUpdater = AppUpdater(applicationContext, "temperance", apiToken = { config.webSyncToken })

        startForegroundNotification()
        registerPackageReceiver()
        ServiceWatchdogWorker.schedulePeriodic(applicationContext)
        startPassiveLoggingPipeline()
        startSyncLoop()
        startIntegrityWatchLoop()
        startUpdateCheckLoop()
    }

    override fun onDestroy() {
        isRunning = false
        packageEventReceiver?.let {
            try { unregisterReceiver(it) } catch (_: Exception) {}
            packageEventReceiver = null
        }
        super.onDestroy()
        if (currentLogger === logger) {
            currentLogger = null
        }
        // If not voluntarily stopped, schedule watchdog restart so OEM kills don't leave it dead
        if (webSync.isLinked() && !config.v2StoppedByUser) {
            ServiceWatchdogWorker.scheduleImmediateRestart(applicationContext, delaySeconds = 5L)
        }
    }

    private fun registerPackageReceiver() {
        // Android 8+ blocks manifest-declared implicit broadcasts for PACKAGE_ADDED/REMOVED;
        // dynamically registering inside the always-on foreground service restores install detection.
        try {
            val receiver = PackageEventReceiver()
            val filter = IntentFilter().apply {
                addAction(Intent.ACTION_PACKAGE_ADDED)
                addAction(Intent.ACTION_PACKAGE_REMOVED)
                addAction(Intent.ACTION_PACKAGE_REPLACED)
                addDataScheme("package")
            }
            ContextCompat.registerReceiver(
                this,
                receiver,
                filter,
                ContextCompat.RECEIVER_EXPORTED,
            )
            packageEventReceiver = receiver
        } catch (e: Exception) {
            Log.w(TAG, "Failed to register dynamic PackageEventReceiver: ${e.message}")
        }
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        super.onTaskRemoved(rootIntent)
        // Swiping Temperance out of Recent Apps must not silently disable logging
        if (webSync.isLinked() && !logger.isStoppedByUser) {
            ServiceWatchdogWorker.scheduleImmediateRestart(applicationContext, delaySeconds = 3L)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        return START_STICKY
    }

    override fun onBind(intent: Intent): IBinder? {
        super.onBind(intent)
        return null
    }

    private fun startForegroundNotification() {
        val openApp = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val n: Notification = NotificationCompat.Builder(this, TemperanceApplication.CHANNEL_MONITOR)
            .setContentTitle(getString(R.string.monitor_service_notification_title))
            .setContentText("Temperance v2 daily logging active")
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setOngoing(true)
            .setCategory(Notification.CATEGORY_SERVICE)
            .setContentIntent(openApp)
            .build()

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(
                    NOTIFICATION_ID,
                    n,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
                )
            } else {
                startForeground(NOTIFICATION_ID, n)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start foreground service: ${e.message}")
            isRunning = false
            stopSelf()
        }
    }

    @OptIn(FlowPreview::class)
    private fun startPassiveLoggingPipeline() {
        TemperanceAccessibilityService.events
            .debounce(1200)
            .onEach { snap ->
                logger.recordAccessibilitySnapshot(snap)
            }
            .launchIn(lifecycleScope)
    }

    private fun startSyncLoop() {
        lifecycleScope.launch(Dispatchers.IO) {
            // Pull exemptions + PII redaction terms shortly after service startup
            delay(3_000L)
            try {
                logger.flushToServer()
            } catch (e: Exception) {
                Log.w(TAG, "initial v2 sync failed", e)
            }
            while (true) {
                delay(SYNC_INTERVAL_MS)
                try {
                    logger.flushToServer()
                } catch (e: Exception) {
                    Log.w(TAG, "v2 sync flush failed", e)
                }
            }
        }
    }

    private fun startIntegrityWatchLoop() {
        lifecycleScope.launch(Dispatchers.IO) {
            var alertedMissingA11y = false
            var loggedMissingA11yLocally = false
            // Give Android 45s after boot/start for accessibility service to bind
            delay(45_000L)
            while (true) {
                val connected = TemperanceAccessibilityService.current != null
                if (!webSync.isLinked()) {
                    alertedMissingA11y = false
                    loggedMissingA11yLocally = false
                } else if (!connected && !config.v2StoppedByUser) {
                    if (!loggedMissingA11yLocally) {
                        loggedMissingA11yLocally = true
                        logger.recordSystemOrIntegrityEvent(
                            eventType = "integrity_event",
                            appName = "temperance-android",
                            title = "Accessibility Service disconnected",
                            snippet = "Temperance Accessibility Service is disconnected on Android — screen activity cannot be logged until re-enabled.",
                        )
                    }
                    if (!alertedMissingA11y) {
                        val sent = webSync.reportLoggingState(
                            "tamper_alert",
                            "Temperance Accessibility Service is disconnected on Android — screen activity cannot be logged until re-enabled.",
                        )
                        // Only mark alerted once the server actually accepts it; retry next cycle if offline
                        if (sent) {
                            alertedMissingA11y = true
                        }
                    }
                } else if (connected) {
                    alertedMissingA11y = false
                    loggedMissingA11yLocally = false
                }
                delay(60_000L)
            }
        }
    }

    private fun startUpdateCheckLoop() {
        lifecycleScope.launch(Dispatchers.IO) {
            while (true) {
                try {
                    if (appUpdater.shouldCheck()) {
                        // Notification-only from background service (Android 10+ blocks background startActivity)
                        appUpdater.checkAndDownload(autoLaunchInstall = false)
                    }
                } catch (e: Exception) {
                    Log.w(TAG, "Update check failed", e)
                }
                delay(UPDATE_CHECK_INTERVAL_MS)
            }
        }
    }

    companion object {
        private const val TAG = "TemperanceMonitorV2"
        private const val NOTIFICATION_ID = 1001
        private const val SYNC_INTERVAL_MS = 5 * 60 * 1000L // 5 minutes
        private const val UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000L // 4 hours

        @Volatile
        var currentLogger: DailyActivityLogger? = null
            private set

        @Volatile
        var isRunning: Boolean = false
            private set
    }
}
