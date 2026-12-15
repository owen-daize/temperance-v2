package com.temperance.shared.update

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.FileProvider
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.util.concurrent.TimeUnit

/**
 * In-app OTA updater for Temperance Android.
 *
 * Checks GitHub Releases (`owen-daize/temperance-v2`) first so any open-source
 * build gets reliable, zero-server-limit APK updates, and falls back to the
 * self-hosted webapp endpoint (`/api/updates/android`) when configured.
 */
class AppUpdater(
    private val context: Context,
    private val appName: String,
    private val apiToken: () -> String? = { null },
    private val onBeforeInstall: (() -> Unit)? = null,
) {
    sealed class UpdateResult {
        data class UpToDate(val currentVersion: String) : UpdateResult()
        data class Downloaded(
            val latestVersion: String,
            val changelog: String?,
            val apkFile: File,
        ) : UpdateResult()
        data class NeedsInstallPermission(
            val latestVersion: String,
            val apkFile: File,
        ) : UpdateResult()
        data class Error(val message: String) : UpdateResult()
    }

    private data class ReleaseCandidate(
        val version: String,
        val changelog: String?,
        val downloadUrl: String,
        val requiresAuth: Boolean,
    )

    private val prefs = context.getSharedPreferences("app_updater", Context.MODE_PRIVATE)

    private val moshi = Moshi.Builder()
        .add(KotlinJsonAdapterFactory())
        .build()

    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(120, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()

    fun shouldCheck(): Boolean {
        val lastCheck = prefs.getLong(KEY_LAST_CHECK, 0L)
        return System.currentTimeMillis() - lastCheck >= CHECK_INTERVAL_MS
    }

    fun getCurrentVersion(): String {
        return try {
            val pInfo = context.packageManager.getPackageInfo(context.packageName, 0)
            pInfo.versionName ?: "2.0.0"
        } catch (_: Exception) {
            "2.0.0"
        }
    }

    /** Backwards-compatible background check helper. Returns true if an update was downloaded. */
    fun checkAndUpdate(): Boolean {
        return when (checkAndDownload(autoLaunchInstall = true)) {
            is UpdateResult.Downloaded, is UpdateResult.NeedsInstallPermission -> true
            else -> false
        }
    }

    /**
     * Checks for a newer APK release, downloads it if available, and optionally
     * launches the Android package installer.
     */
    fun checkAndDownload(autoLaunchInstall: Boolean = true): UpdateResult {
        val currentVersion = getCurrentVersion()
        Log.i(TAG, "Checking for $appName updates (current=$currentVersion)")
        prefs.edit().putLong(KEY_LAST_CHECK, System.currentTimeMillis()).apply()

        val candidate = try {
            fetchGithubRelease() ?: fetchWebappRelease(currentVersion)
        } catch (e: Exception) {
            Log.w(TAG, "Update check failed", e)
            return UpdateResult.Error("Couldn't reach update server: ${e.message ?: "offline"}")
        }

        if (candidate == null) {
            return UpdateResult.UpToDate(currentVersion)
        }

        if (compareVersions(candidate.version, currentVersion) <= 0) {
            Log.i(TAG, "Installed version $currentVersion is up to date (latest=${candidate.version})")
            return UpdateResult.UpToDate(currentVersion)
        }

        Log.i(TAG, "Update available: ${candidate.version} -> ${candidate.downloadUrl}")
        val apkFile = File(context.cacheDir, "$appName-update-${candidate.version}.apk")
        try {
            val dlReq = Request.Builder()
                .url(candidate.downloadUrl)
                .header("User-Agent", "Temperance-Android/$currentVersion")
                .apply {
                    if (candidate.requiresAuth) {
                        val token = apiToken()
                        if (!token.isNullOrBlank()) header("x-api-key", token)
                    }
                }
                .build()

            http.newCall(dlReq).execute().use { resp ->
                if (!resp.isSuccessful) {
                    return UpdateResult.Error("APK download failed (HTTP ${resp.code})")
                }
                val body = resp.body ?: return UpdateResult.Error("Empty APK download")
                body.byteStream().use { input ->
                    apkFile.outputStream().use { output ->
                        input.copyTo(output)
                    }
                }
            }
        } catch (e: Exception) {
            apkFile.delete()
            Log.w(TAG, "APK download error", e)
            return UpdateResult.Error("Download error: ${e.message ?: "network error"}")
        }

        if (apkFile.length() < 100_000L) {
            apkFile.delete()
            return UpdateResult.Error("Downloaded update file was incomplete")
        }

        Log.i(TAG, "APK downloaded: ${apkFile.length()} bytes (v${candidate.version})")
        onBeforeInstall?.invoke()
        showUpdateNotification(candidate.version, candidate.changelog, apkFile)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !context.packageManager.canRequestPackageInstalls()
        ) {
            return UpdateResult.NeedsInstallPermission(candidate.version, apkFile)
        }

        if (autoLaunchInstall) {
            launchInstaller(apkFile)
        }
        return UpdateResult.Downloaded(candidate.version, candidate.changelog, apkFile)
    }

    fun launchInstaller(apkFile: File): Boolean {
        return try {
            context.startActivity(createInstallIntent(apkFile))
            true
        } catch (e: Exception) {
            Log.w(TAG, "Could not launch APK installer", e)
            false
        }
    }

    fun openInstallUnknownAppsSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val intent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}"),
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
        }
    }

    private fun fetchGithubRelease(): ReleaseCandidate? {
        val req = Request.Builder()
            .url(GITHUB_LATEST_RELEASE_URL)
            .header("Accept", "application/vnd.github+json")
            .header("User-Agent", "Temperance-Android/${getCurrentVersion()}")
            .build()

        http.newCall(req).execute().use { resp ->
            if (resp.code == 404) {
                // Repo has no GitHub Releases published yet — treat as up to date.
                return null
            }
            if (!resp.isSuccessful) {
                Log.w(TAG, "GitHub release check HTTP ${resp.code}")
                return null
            }
            val body = resp.body?.string() ?: return null
            val adapter = moshi.adapter(Map::class.java)
            @Suppress("UNCHECKED_CAST")
            val map = adapter.fromJson(body) as? Map<String, Any?> ?: return null
            val rawTag = (map["tag_name"] as? String)?.trim() ?: return null
            val cleanVersion = rawTag.removePrefix("v").removePrefix("V")
            val changelog = (map["body"] as? String)?.trim()?.take(400)
            val assets = map["assets"] as? List<*> ?: emptyList<Any>()
            val apkUrl = assets.mapNotNull { it as? Map<*, *> }
                .firstOrNull { asset ->
                    val name = (asset["name"] as? String)?.lowercase().orEmpty()
                    name.endsWith(".apk")
                }
                ?.get("browser_download_url") as? String
                ?: return null
            return ReleaseCandidate(
                version = cleanVersion,
                changelog = changelog,
                downloadUrl = apkUrl,
                requiresAuth = false,
            )
        }
    }

    private fun fetchWebappRelease(currentVersion: String): ReleaseCandidate? {
        val token = apiToken()
        val checkUrl = "$BASE_URL/api/updates/android?app=$appName&current_version=$currentVersion"
        val req = Request.Builder()
            .url(checkUrl)
            .apply { if (!token.isNullOrBlank()) header("x-api-key", token) }
            .build()

        return try {
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return null
                val body = resp.body?.string() ?: return null
                val adapter = moshi.adapter(Map::class.java)
                @Suppress("UNCHECKED_CAST")
                val map = adapter.fromJson(body) as? Map<String, Any?> ?: return null
                val available = map["update_available"] as? Boolean ?: false
                if (!available) return null
                val latestVersion = (map["latest_version"] as? String)?.trim() ?: return null
                val changelog = map["changelog"] as? String
                val url = (map["download_url"] as? String)?.takeIf { it.isNotBlank() }
                    ?: "$BASE_URL/api/updates/android/download?app=$appName"
                ReleaseCandidate(
                    version = latestVersion,
                    changelog = changelog,
                    downloadUrl = url,
                    requiresAuth = url.startsWith(BASE_URL),
                )
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun compareVersions(a: String, b: String): Int {
        val pa = a.substringBefore("-").split(".").map { it.toIntOrNull() ?: 0 }
        val pb = b.substringBefore("-").split(".").map { it.toIntOrNull() ?: 0 }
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
            context,
            NOTIFICATION_REQ_CODE,
            installIntent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

        val title = "${appName.replaceFirstChar { it.uppercase() }} v$version ready"
        val text = changelog?.takeIf { it.isNotBlank() } ?: "Tap to install the latest Temperance update."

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
                "application/vnd.android.package-archive",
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
                },
            )
        }
    }

    companion object {
        private const val TAG = "AppUpdater"
        private const val BASE_URL = "https://temperance-app.vercel.app"
        private const val GITHUB_LATEST_RELEASE_URL =
            "https://api.github.com/repos/owen-daize/temperance-v2/releases/latest"
        private const val CHANNEL_UPDATES = "app_updates"
        private const val NOTIFICATION_ID = 9001
        private const val NOTIFICATION_REQ_CODE = 9001
        private const val KEY_LAST_CHECK = "last_update_check"
        private const val CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000L
    }
}
