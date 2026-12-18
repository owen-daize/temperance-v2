package com.temperance.app.receivers

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import android.util.Log
import com.temperance.app.TemperanceApplication
import com.temperance.app.data.WebSyncClient
import com.temperance.app.service.ServiceWatchdogWorker
import com.temperance.app.service.TemperanceAccessibilityService
import com.temperance.app.service.TemperanceMonitorService
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * Restarts the monitor service after a reboot or after the app is
 * upgraded (MY_PACKAGE_REPLACED). Parity with the systemd Restart=always
 * + install.sh setup on Linux — the monitor should come back up
 * automatically any time the OS / install state resets.
 *
 * Only restarts if the user has an active protection level. On 'unsafe'
 * the monitor stays off across reboots, which is intentional: 'unsafe'
 * means "I'm not using the accountability layer right now."
 */
class BootReceiver : BroadcastReceiver() {

    private val ACCESSIBILITY_ALERT_COOLDOWN = 86_400_000L // 24 hours

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action != Intent.ACTION_BOOT_COMPLETED &&
            action != Intent.ACTION_MY_PACKAGE_REPLACED &&
            action != "android.intent.action.QUICKBOOT_POWERON") return

        val app = context.applicationContext as? TemperanceApplication ?: return

        Log.i(TAG, "Boot/update received ($action) — starting monitor service & watchdog")
        ServiceWatchdogWorker.schedulePeriodic(context)
        val svc = Intent(context, TemperanceMonitorService::class.java)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(svc)
            } else {
                context.startService(svc)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Direct FGS start after boot failed, deferring to watchdog: ${e.message}")
            ServiceWatchdogWorker.scheduleImmediateRestart(context, delaySeconds = 5L)
        }

        // Check if accessibility service is still enabled after the reboot (persisted cooldown).
        val webSync = WebSyncClient(app.config)
        if (webSync.isLinked() && !app.config.v2StoppedByUser && !isAccessibilityEnabled(context)) {
            val now = System.currentTimeMillis()
            if (now - app.config.lastBootA11yAlertAt > ACCESSIBILITY_ALERT_COOLDOWN) {
                val pendingResult = goAsync()
                CoroutineScope(kotlinx.coroutines.SupervisorJob() + Dispatchers.IO).launch {
                    try {
                        val sent = webSync.reportLoggingState(
                            "tamper_alert",
                            "The Android device rebooted but the Temperance Accessibility Service is disabled — activity logging is inactive until re-enabled in Settings.",
                        )
                        if (sent) {
                            app.config.lastBootA11yAlertAt = now
                        }
                    } catch (e: Exception) {
                        Log.w(TAG, "Failed to report accessibility state: ${e.message}")
                    } finally {
                        pendingResult.finish()
                    }
                }
            }
        }
    }

    private fun isAccessibilityEnabled(context: Context): Boolean {
        val enabled = Settings.Secure.getString(
            context.contentResolver,
            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
        ) ?: return false
        val component = "${context.packageName}/${TemperanceAccessibilityService::class.java.name}"
        return enabled.split(':').any { it.equals(component, ignoreCase = true) }
    }

    companion object {
        private const val TAG = "TemperanceBoot"
    }
}
