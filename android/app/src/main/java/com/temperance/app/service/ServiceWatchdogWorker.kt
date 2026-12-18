package com.temperance.app.service

import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.temperance.app.TemperanceApplication
import com.temperance.app.data.WebSyncClient
import java.util.concurrent.TimeUnit

/**
 * Periodic + one-shot WorkManager watchdog that keeps `TemperanceMonitorService`
 * alive across aggressive OEM battery killers, swipes from Recents, and crashes.
 *
 * Parity with `Restart=always` (systemd) on Linux and `RestartOnFailure` (Task
 * Scheduler) on Windows.
 */
class ServiceWatchdogWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val app = applicationContext as? TemperanceApplication ?: return Result.success()
        val webSync = WebSyncClient(app.config)

        if (!TemperanceMonitorService.isRunning) {
            Log.w(TAG, "Watchdog detected monitor service not running — attempting restart")
            val svc = Intent(applicationContext, TemperanceMonitorService::class.java)
            // Prefer starting from an active AccessibilityService context (exempt from Android 12+ FGS BAL)
            val starterCtx: Context = TemperanceAccessibilityService.current ?: applicationContext
            var restarted = false
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    starterCtx.startForegroundService(svc)
                } else {
                    starterCtx.startService(svc)
                }
                restarted = true
            } catch (e: Exception) {
                Log.w(TAG, "Watchdog failed to start foreground service: ${e.message}")
            }

            if (webSync.isLinked() && !app.config.v2StoppedByUser) {
                val now = System.currentTimeMillis()
                // Rate-limit watchdog tamper alerts to avoid 15-minute spam when Android blocks background FGS starts
                if (now - app.config.lastWatchdogAlertAt >= ALERT_COOLDOWN_MS) {
                    val msg = if (restarted) {
                        "Temperance Android monitor service was stopped or killed by the system and auto-restarted by the watchdog."
                    } else {
                        "Temperance Android monitor service was killed and Android blocked background restart — open Temperance or re-enable Accessibility to resume logging."
                    }
                    try {
                        if (webSync.reportLoggingState("tamper_alert", msg)) {
                            app.config.lastWatchdogAlertAt = now
                        }
                    } catch (_: Exception) {
                    }
                }
            }
        }

        // Also opportunistically verify Accessibility Service is still bound
        if (
            webSync.isLinked() &&
            TemperanceAccessibilityService.current == null &&
            !app.config.v2StoppedByUser
        ) {
            Log.w(TAG, "Watchdog: Accessibility Service is disconnected while device is linked")
        }

        return Result.success()
    }

    companion object {
        private const val TAG = "TemperanceWatchdog"
        private const val PERIODIC_WORK_NAME = "temperance_service_watchdog_periodic"
        private const val IMMEDIATE_WORK_NAME = "temperance_service_watchdog_now"
        private const val ALERT_COOLDOWN_MS = 2 * 60 * 60 * 1000L // 2 hours

        /** Schedule a 15-minute repeating watchdog (WorkManager minimum interval). */
        fun schedulePeriodic(context: Context) {
            val req = PeriodicWorkRequestBuilder<ServiceWatchdogWorker>(
                15L, TimeUnit.MINUTES,
            ).build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                PERIODIC_WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                req,
            )
        }

        /** Schedule a quick one-shot restart (e.g., from `onTaskRemoved`). */
        fun scheduleImmediateRestart(context: Context, delaySeconds: Long = 5L) {
            val req = OneTimeWorkRequestBuilder<ServiceWatchdogWorker>()
                .setInitialDelay(delaySeconds, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                IMMEDIATE_WORK_NAME,
                ExistingWorkPolicy.REPLACE,
                req,
            )
        }
    }
}
