package com.temperance.app

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.os.Build
import android.util.Log
import com.temperance.app.data.TemperanceDatabase
import com.temperance.app.data.ConfigRepository
import com.temperance.app.service.ServiceWatchdogWorker
import com.temperance.app.service.TemperanceMonitorService

/**
 * Entry point. Initializes the database + config, creates notification channels,
 * and kicks the foreground service so monitoring restarts on every launch.
 *
 * This is the Android equivalent of daemon.py's top-level init block on desktop.
 */
class TemperanceApplication : Application() {

    lateinit var database: TemperanceDatabase
        private set

    lateinit var config: ConfigRepository
        private set

    override fun onCreate() {
        super.onCreate()
        instance = this

        database = TemperanceDatabase.create(this)
        config = ConfigRepository(this)

        createNotificationChannels()
        startMonitorServiceIfProtected()
        ServiceWatchdogWorker.schedulePeriodic(this)
    }

    /**
     * Start the monitor foreground service unconditionally.
     * The blocker runs at ALL levels (including unsafe). The level only
     * controls whether the partner gets alerts and whether approval is
     * needed for settings changes.
     */
    private fun startMonitorServiceIfProtected() {
        val intent = Intent(this, TemperanceMonitorService::class.java)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent)
            } else {
                startService(intent)
            }
        } catch (e: Exception) {
            // Android 12–15 throws ForegroundServiceStartNotAllowedException when the process
            // is woken in the background (e.g. WorkManager, BroadcastReceiver, Accessibility).
            // Never crash Application.onCreate(); AccessibilityService / Watchdog will start it cleanly.
            Log.w("TemperanceApp", "Deferred FGS start from background: ${e.message}")
        }
    }

    private fun createNotificationChannels() {
        val manager = getSystemService(NotificationManager::class.java)

        manager.createNotificationChannel(NotificationChannel(
            CHANNEL_MONITOR,
            "Monitor service",
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = "Persistent notification for the always-on content monitor."
            setShowBadge(false)
        })

        manager.createNotificationChannel(NotificationChannel(
            CHANNEL_ALERTS,
            "Accountability alerts",
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = "Alerts when flagged content is detected or a new app is installed."
        })

        manager.createNotificationChannel(NotificationChannel(
            CHANNEL_CHALLENGES,
            "Challenges",
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = "Challenge prompts when authorization is required."
        })
    }

    companion object {
        const val CHANNEL_MONITOR = "temperance_monitor"
        const val CHANNEL_ALERTS = "temperance_alerts"
        const val CHANNEL_CHALLENGES = "temperance_challenges"

        lateinit var instance: TemperanceApplication
            private set
    }
}
