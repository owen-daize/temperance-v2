package com.temperance.app.receivers

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.util.Log
import androidx.core.app.NotificationCompat
import com.temperance.app.R
import com.temperance.app.TemperanceApplication
import com.temperance.app.data.EventRow
import com.temperance.app.data.WebSyncClient
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * App install / remove monitoring — the Android analog of desktop's
 * app_monitor watching for "did the user install a bypass browser?"
 *
 * PACKAGE_ADDED fires when a package is newly installed (from any
 * source — Play Store, sideload, APK). PACKAGE_REPLACED fires when
 * the user updates an existing package. PACKAGE_REMOVED fires when
 * something gets uninstalled.
 *
 * Our job here is:
 *   1. Log the event to the database (for the activity history view)
 *   2. If the user has monitor_app_installs on and a protection level,
 *      notify the accountability partner.
 *   3. Skip our own package events to avoid feedback loops.
 *
 * Note: we can't *block* an install from here — Android fires the
 * broadcast AFTER the install has already succeeded. Hard-blocking
 * requires Device Owner + DISALLOW_INSTALL_APPS (see device admin
 * receiver). What we CAN do is alert immediately and log.
 */
class PackageEventReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        val pkg = intent.data?.schemeSpecificPart ?: return
        if (pkg == context.packageName) return  // ignore self

        val app = context.applicationContext as? TemperanceApplication ?: return
        if (!app.config.monitorAppInstalls) return

        val isReplacing = intent.getBooleanExtra(Intent.EXTRA_REPLACING, false)
        val (severity, summary) = when (action) {
            Intent.ACTION_PACKAGE_ADDED -> {
                if (isReplacing) return  // will fire PACKAGE_REPLACED too; dedupe
                "alert" to "App installed: $pkg (${humanLabel(context, pkg)})"
            }
            Intent.ACTION_PACKAGE_REPLACED ->
                "info" to "App updated: $pkg"
            Intent.ACTION_PACKAGE_REMOVED -> {
                if (isReplacing) return
                "info" to "App uninstalled: $pkg"
            }
            else -> return
        }

        Log.i(TAG, "pkg event: $action $pkg -> $severity")

        val pendingResult = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                runCatching {
                    app.database.eventDao().insert(
                        EventRow(
                            timestamp = System.currentTimeMillis(),
                            packageName = pkg,
                            source = "package_event",
                            severity = severity,
                            summary = summary,
                        )
                    )
                }

                // Record in Temperance v2 daily activity stream for AI circumvention review
                runCatching {
                    val event = mapOf(
                        "timestamp" to java.time.Instant.now().toString(),
                        "event_type" to "system_event",
                        "app_name" to "package-manager",
                        "title" to summary,
                        "snippet" to "Android package event ($action): $pkg (${humanLabel(context, pkg)})",
                    )
                    WebSyncClient(app.config).ingestV2Events(listOf(event))
                }

                // Alert the partner for install events in partner mode. Silently
                // ignore the send failure — WebSyncClient already retries/logs.
                if (severity == "alert" && app.config.isPartnerMode()) {
                    WebSyncClient(app.config).sendAlert(
                        subject = "Temperance: new app installed",
                        body = "Package: $pkg\nLabel: ${humanLabel(context, pkg)}\n" +
                            "Source: Android PackageEventReceiver",
                        type = "app_install",
                    )
                }
            } finally {
                pendingResult.finish()
            }
        }

        if (severity == "alert") {
            showUserNotification(context, pkg)
        }
    }

    private fun humanLabel(context: Context, pkg: String): String = try {
        val pm = context.packageManager
        val info = pm.getApplicationInfo(pkg, 0)
        pm.getApplicationLabel(info).toString()
    } catch (_: PackageManager.NameNotFoundException) {
        pkg
    }

    private fun showUserNotification(context: Context, pkg: String) {
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        val n = NotificationCompat.Builder(context, TemperanceApplication.CHANNEL_ALERTS)
            .setSmallIcon(android.R.drawable.stat_sys_warning)
            .setContentTitle(context.getString(R.string.install_detected_title))
            .setContentText(context.getString(R.string.install_detected_body, pkg))
            .setAutoCancel(true)
            .build()
        nm.notify(pkg.hashCode(), n)
    }

    companion object {
        private const val TAG = "TemperancePkgEvent"
    }
}
