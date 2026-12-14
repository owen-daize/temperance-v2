package com.temperance.app.receivers

import android.app.admin.DeviceAdminReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.util.Log
import com.temperance.app.TemperanceApplication
import com.temperance.app.data.EventRow
import com.temperance.app.data.WebSyncClient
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
        // disabling device admin. We use it to state the accountability
        // consequences; the app's own UI should already have gated this
        // via challenges or partner approval before the user got here.
        logEvent(context, "alert", "Device admin disable requested by user")
        alertPartner(context, "ALERT: Device admin disable REQUESTED on Android. " +
            "User is attempting to remove uninstall protection.")
        return "Disabling Temperance's uninstall protection will notify your accountability partner " +
            "and log this action. If your level is Locked, Moderate, or Strict you are expected to " +
            "complete the authorized removal flow in the app first, not here."
    }

    override fun onDisabled(context: Context, intent: Intent) {
        Log.w(TAG, "Device admin disabled")
        logEvent(context, "alert", "Device admin disabled — uninstall protection OFF")
        alertPartner(context, "Device admin disabled — uninstall protection is now OFF. " +
            "The user can freely uninstall Temperance.")
    }

    private fun logEvent(context: Context, severity: String, summary: String) {
        val app = context.applicationContext as? TemperanceApplication ?: return
        CoroutineScope(Dispatchers.IO).launch {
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
        }
    }

    private fun alertPartner(context: Context, body: String) {
        val app = context.applicationContext as? TemperanceApplication ?: return
        if (!app.config.isPartnerMode()) return
        CoroutineScope(Dispatchers.IO).launch {
            runCatching {
                WebSyncClient(app.config).sendAlert(
                    subject = "Temperance: uninstall protection disabled",
                    body = body,
                    type = "device_admin",
                )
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
