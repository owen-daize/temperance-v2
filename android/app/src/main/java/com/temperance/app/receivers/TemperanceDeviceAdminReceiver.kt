package com.temperance.app.receivers

import android.app.admin.DeviceAdminReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.util.Log
import com.temperance.app.TemperanceApplication
import com.temperance.app.data.EventRow
import com.temperance.app.data.WebSyncClient
import com.temperance.app.service.TemperanceMonitorService
import com.temperance.app.v2.DailyActivityLogger
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * Android equivalent of the Linux systemd hardening + sudoers gate.
 *
 * When active, the OS prevents uninstall of this app without first
 * disabling device admin. On `locked` accountability level we intercept
 * [onDisableRequested] to display a disclaimer — the actual challenge
 * gate happens in the UI before the user can even get to the
 * "disable device admin" system screen.
 *
 * If elevated to **device owner** via `dpm set-device-owner` at install
 * time, this same receiver can also enforce DISALLOW_INSTALL_APPS —
 * preventing sideloading AND Play Store installs. That's the strongest
 * level of install regulation Android exposes to a non-MDM app.
 */
class TemperanceDeviceAdminReceiver : DeviceAdminReceiver() {

    override fun onEnabled(context: Context, intent: Intent) {
        Log.i(TAG, "Device admin enabled")
        logEvent(context, "info", "Device admin activated — uninstall protection now active")
    }

    override fun onDisableRequested(context: Context, intent: Intent): CharSequence {
        // The system shows this string to the user before they confirm
        // disabling device admin. Immediately log + notify accountability partner via v2 endpoint.
        recordAndAlert(
            context = context,
            severity = "alert",
            title = "Device admin disable requested",
            body = "ALERT: Device admin disable REQUESTED on Android. User is attempting to remove uninstall protection.",
        )
        return "Disabling Temperance's uninstall protection will immediately notify your accountability partner " +
            "and record this event in today's daily report."
    }

    override fun onDisabled(context: Context, intent: Intent) {
        Log.w(TAG, "Device admin disabled")
        recordAndAlert(
            context = context,
            severity = "alert",
            title = "Device admin disabled — uninstall protection OFF",
            body = "Device admin disabled on Android — uninstall protection is now OFF. Temperance can now be uninstalled.",
        )
    }

    private fun logEvent(context: Context, severity: String, summary: String) {
        val app = context.applicationContext as? TemperanceApplication ?: return
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                runCatching {
                    app.database.eventDao().insert(
                        EventRow(
                            timestamp = System.currentTimeMillis(),
                            packageName = context.packageName,
                            source = "device_admin",
                            severity = severity,
                            summary = summary,
                        )
                    )
                }
            } finally {
                pending.finish()
            }
        }
    }

    private fun recordAndAlert(context: Context, severity: String, title: String, body: String) {
        val app = context.applicationContext as? TemperanceApplication ?: return
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                runCatching {
                    app.database.eventDao().insert(
                        EventRow(
                            timestamp = System.currentTimeMillis(),
                            packageName = context.packageName,
                            source = "device_admin",
                            severity = severity,
                            summary = title,
                        )
                    )
                }
                val webSync = WebSyncClient(app.config)
                if (webSync.isLinked()) {
                    // Persist offline integrity event first so it's never lost if offline
                    runCatching {
                        val logger = TemperanceMonitorService.currentLogger
                            ?: DailyActivityLogger(webSync, context.applicationContext)
                        logger.recordSystemOrIntegrityEvent(
                            eventType = "integrity_event",
                            appName = "temperance-android",
                            title = title,
                            snippet = body,
                        )
                    }
                    // Send immediate v2 tamper alert (covers partner_links + email + push)
                    runCatching {
                        webSync.reportLoggingState("tamper_alert", body)
                    }
                }
            } finally {
                pending.finish()
            }
        }
    }

    companion object {
        private const val TAG = "TemperanceDeviceAdmin"

        /** Component reference for DevicePolicyManager calls from elsewhere. */
        fun component(context: Context): ComponentName =
            ComponentName(context, TemperanceDeviceAdminReceiver::class.java)
    }
}
