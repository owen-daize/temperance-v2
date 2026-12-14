package com.temperance.app.v2

import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.PowerManager
import android.os.UserManager
import android.provider.Settings
import com.temperance.app.receivers.TemperanceDeviceAdminReceiver
import com.temperance.app.service.TemperanceAccessibilityService
import java.io.File

/**
 * Temperance v2 — First-Time Android Circumvention Risk & Readiness Scanner.
 *
 * Collects a strictly read-only inventory of common Android accountability
 * bypass surfaces and sends it to `POST /api/v2/audit` so the AI can recommend
 * practical setup improvements to the user and accountability partner.
 */
object AndroidAuditScanner {

    private val ROOT_PATHS = listOf(
        "/system/bin/su", "/system/xbin/su", "/sbin/su",
        "/data/local/su", "/data/local/bin/su", "/su/bin/su",
    )

    private val ROOT_PACKAGES = setOf(
        "com.topjohnwu.magisk", "io.github.vvb2060.magisk",
        "me.weishu.kernelsu", "moe.shizuku.privileged.api",
        "eu.chainfire.supersu",
    )

    private val VPN_AND_PRIVACY_KEYWORDS = listOf(
        "vpn", "torproject", "orbot", "protonvpn", "mullvad", "nordvpn",
        "surfshark", "windscribe", "wireguard", "tailscale", "privatebrowser",
        "duckduckgo", "vault", "applock", "parallel", "dualspace", "clone",
    )

    private val BROWSER_PACKAGES = setOf(
        "com.android.chrome", "org.mozilla.firefox", "com.brave.browser",
        "com.microsoft.emmx", "com.opera.browser", "com.opera.mini.native",
        "com.vivaldi.browser", "org.torproject.torbrowser",
        "com.duckduckgo.mobile.android", "com.sec.android.app.sbrowser",
        "com.kiwibrowser.browser", "com.ecosia.android",
    )

    fun collectInventory(context: Context): Map<String, Any?> {
        val pm = context.packageManager
        val installed = try {
            pm.getInstalledPackages(0).map { it.packageName }
        } catch (_: Exception) {
            emptyList()
        }
        val installedSet = installed.toSet()

        val rootSignals = mutableListOf<String>()
        if (Build.TAGS?.contains("test-keys") == true) rootSignals.add("test-keys build")
        ROOT_PATHS.filter { File(it).exists() }.forEach { rootSignals.add("binary:$it") }
        ROOT_PACKAGES.filter { it in installedSet }.forEach { rootSignals.add("app:$it") }

        val userManager = context.getSystemService(Context.USER_SERVICE) as? UserManager
        val profileCount = try {
            userManager?.userProfiles?.size ?: 1
        } catch (_: Exception) { 1 }

        val hasSecureFolder = "com.samsung.knox.securefolder" in installedSet
        val devOptionsOn = Settings.Global.getInt(
            context.contentResolver, Settings.Global.DEVELOPMENT_SETTINGS_ENABLED, 0
        ) == 1
        val adbEnabled = Settings.Global.getInt(
            context.contentResolver, Settings.Global.ADB_ENABLED, 0
        ) == 1

        val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
        val adminActive = dpm?.isAdminActive(
            ComponentName(context, TemperanceDeviceAdminReceiver::class.java)
        ) == true

        val powerMgr = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val ignoringBatteryOpt = powerMgr?.isIgnoringBatteryOptimizations(context.packageName) == true

        val browsersFound = BROWSER_PACKAGES.filter { it in installedSet }.sorted()
        val vpnOrVaultApps = installed.filter { pkg ->
            VPN_AND_PRIVACY_KEYWORDS.any { kw -> pkg.lowercase().contains(kw) }
        }.sorted().take(30)

        return mapOf(
            "device_model" to "${Build.MANUFACTURER} ${Build.MODEL}",
            "android_version" to Build.VERSION.RELEASE,
            "sdk_int" to Build.VERSION.SDK_INT,
            "root_indicators" to rootSignals,
            "user_profile_count" to profileCount,
            "samsung_secure_folder_installed" to hasSecureFolder,
            "developer_options_enabled" to devOptionsOn,
            "usb_debugging_enabled" to adbEnabled,
            "installed_browsers" to browsersFound,
            "vpn_privacy_and_clone_apps" to vpnOrVaultApps,
            "permissions" to mapOf(
                "accessibility_connected" to (TemperanceAccessibilityService.current != null),
                "device_admin_active" to adminActive,
                "battery_optimization_exempt" to ignoringBatteryOpt,
            ),
        )
    }
}
