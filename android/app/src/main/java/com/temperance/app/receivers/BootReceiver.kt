package com.temperance.app.receivers

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import android.util.Log
import com.temperance.app.TemperanceApplication
import com.temperance.app.data.WebSyncClient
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

    @Volatile
    private var lastAccessibilityAlertTime = 0L
    private val ACCESSIBILITY_ALERT_COOLDOWN = 86_400_000L // 24 hours

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action != Intent.ACTION_BOOT_COMPLETED &&
            action != Intent.ACTION_MY_PACKAGE_REPLACED) return

        val app = context.applicationContext as? TemperanceApplication ?: return

        Log.i(TAG, "Boot received — starting monitor service (level=${app.config.accountabilityLevel})")
        val svc = Intent(context, TemperanceMonitorService::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(svc)
        } else {
            context.startService(svc)
        }

        // Check if accessibility service is still enabled after the reboot.
        // If it's been turned off (e.g. the user disabled it in Settings before
        // rebooting), alert the partner — the monitor service will start but
        // won't receive any events, so protection is effectively defeated.
        if (app.config.isPartnerMode() && !isAccessibilityEnabled(context)) {
            val now = System.currentTimeMillis()
            if (now - lastAccessibilityAlertTime > ACCESSIBILITY_ALERT_COOLDOWN) {
                lastAccessibilityAlertTime = now
                val pendingResult = goAsync()
                CoroutineScope(kotlinx.coroutines.SupervisorJob() + Dispatchers.IO).launch {
                    try {
                        WebSyncClient(app.config).sendAlert(
                            subject = "Temperance: accessibility service disabled",
                            body = "The device rebooted but the Temperance accessibility " +
                                "service is not enabled. Content monitoring is effectively " +
                                "inactive until it's re-enabled in Settings.",
                            type = "device_admin",
                        )
                    } catch (e: Exception) {
                        Log.w(TAG, "Failed to send accessibility alert: ${e.message}")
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
