package com.temperance.shared.update

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.FileProvider
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.util.concurrent.TimeUnit

class AppUpdater(
    private val context: Context,
    private val appName: String,
    private val apiToken: () -> String?,
    private val onBeforeInstall: (() -> Unit)? = null,
) {
    private val prefs = context.getSharedPreferences("app_updater", Context.MODE_PRIVATE)

    private val moshi = Moshi.Builder()
        .add(KotlinJsonAdapterFactory())
        .build()

    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()

    fun shouldCheck(): Boolean {
        val lastCheck = prefs.getLong(KEY_LAST_CHECK, 0L)
        return System.currentTimeMillis() - lastCheck >= CHECK_INTERVAL_MS
    }

    fun checkAndUpdate(): Boolean {
        val currentVersion = getCurrentVersion()
        Log.i(TAG, "Checking for $appName updates (current=$currentVersion)")

        prefs.edit().putLong(KEY_LAST_CHECK, System.currentTimeMillis()).apply()

        try {
            val token = apiToken()
            val checkUrl = "$BASE_URL/api/updates/android?app=$appName&current_version=$currentVersion"
            val checkReqBuilder = Request.Builder().url(checkUrl)
            if (!token.isNullOrBlank()) {
                checkReqBuilder.header("x-api-key", token)
            }

            val updateInfo = http.newCall(checkReqBuilder.build()).execute().use { resp ->
                if (!resp.isSuccessful) {
                    Log.w(TAG, "Update check failed: HTTP ${resp.code}")
                    return false
                }
                val body = resp.body?.string() ?: return false
                val adapter = moshi.adapter(Map::class.java)
                @Suppress("UNCHECKED_CAST")
                adapter.fromJson(body) as? Map<String, Any?> ?: return false
            }

            val updateAvailable = updateInfo["update_available"] as? Boolean ?: false
            if (!updateAvailable) {
                Log.i(TAG, "No update available")
                return false
            }

            val latestVersion = updateInfo["latest_version"] as? String ?: "unknown"
            val changelog = updateInfo["changelog"] as? String
            Log.i(TAG, "Update available: $latestVersion")

            if (compareVersions(latestVersion, currentVersion) <= 0) {
                Log.w(TAG, "Server version $latestVersion is not newer than $currentVersion — skipping")
                return false
            }

            val downloadUrl = "$BASE_URL/api/updates/android/download?app=$appName"
            val dlReqBuilder = Request.Builder().url(downloadUrl)
            if (!token.isNullOrBlank()) {
                dlReqBuilder.header("x-api-key", token)
            }

            val apkFile = File(context.cacheDir, "$appName-update.apk")

            val downloadedVersion = http.newCall(dlReqBuilder.build()).execute().use { resp ->
                if (!resp.isSuccessful) {
                    Log.w(TAG, "APK download failed: HTTP ${resp.code}")
                    return false
                }
                resp.body?.byteStream()?.use { input ->
                    apkFile.outputStream().use { output ->
                        input.copyTo(output)
                    }
                } ?: return false
                resp.header("X-Version")
            }

            if (downloadedVersion != null && compareVersions(downloadedVersion, currentVersion) <= 0) {
                Log.w(TAG, "Downloaded APK version $downloadedVersion is not newer than $currentVersion — discarding")
                apkFile.delete()
                return false
            }

            Log.i(TAG, "APK downloaded: ${apkFile.length()} bytes (version=$downloadedVersion)")

            onBeforeInstall?.invoke()
            showUpdateNotification(latestVersion, changelog, apkFile)
            try {
                context.startActivity(createInstallIntent(apkFile))
            } catch (e: Exception) {
                Log.w(TAG, "Could not auto-launch install", e)
            }
            return true

        } catch (e: Exception) {
            Log.w(TAG, "Update check error", e)
            return false
        }
    }

    private fun getCurrentVersion(): String {
        return try {
            val pInfo = context.packageManager.getPackageInfo(context.packageName, 0)
            pInfo.versionName ?: "1.0.0"
        } catch (e: Exception) {
            "1.0.0"
        }
    }

    private fun compareVersions(a: String, b: String): Int {
        val pa = a.split(".").map { it.toIntOrNull() ?: 0 }
        val pb = b.split(".").map { it.toIntOrNull() ?: 0 }
        for (i in 0 until maxOf(pa.size, pb.size)) {
            val na = pa.getOrElse(i) { 0 }
            val nb = pb.getOrElse(i) { 0 }
            if (na > nb) return 1
            if (na < nb) return -1
        }
        return 0
    }

    private fun showUpdateNotification(version: String, changelog: String?, apkFile: File) {
        ensureNotificationChannel()

        val installIntent = createInstallIntent(apkFile)
        val pendingIntent = PendingIntent.getActivity(
            context, NOTIFICATION_REQ_CODE,
            installIntent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

        val title = "${appName.replaceFirstChar { it.uppercase() }} update $version"
        val text = changelog ?: "A new version is available. Tap to install."

        val notification = NotificationCompat.Builder(context, CHANNEL_UPDATES)
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build()

        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIFICATION_ID, notification)
    }

    private fun createInstallIntent(apkFile: File): Intent {
        val intent = Intent(Intent.ACTION_VIEW)
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            val authority = "${context.packageName}.fileprovider"
            val uri = FileProvider.getUriForFile(context, authority, apkFile)
            intent.setDataAndType(uri, "application/vnd.android.package-archive")
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } else {
            intent.setDataAndType(
                Uri.fromFile(apkFile),
                "application/vnd.android.package-archive"
            )
        }

        return intent
    }

    private fun ensureNotificationChannel() {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (nm.getNotificationChannel(CHANNEL_UPDATES) == null) {
            nm.createNotificationChannel(
                NotificationChannel(
                    CHANNEL_UPDATES,
                    "App updates",
                    NotificationManager.IMPORTANCE_HIGH,
                ).apply {
                    description = "Notifications when a new app version is available."
                }
            )
        }
    }

    companion object {
        private const val TAG = "AppUpdater"
        private const val BASE_URL = "https://temperance-app.vercel.app"
        private const val CHANNEL_UPDATES = "app_updates"
        private const val NOTIFICATION_ID = 9001
        private const val NOTIFICATION_REQ_CODE = 9001
        private const val KEY_LAST_CHECK = "last_update_check"
        private const val CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000L
    }
}
