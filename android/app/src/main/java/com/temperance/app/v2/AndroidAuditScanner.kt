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
import com.temperance.app.ui.screens.hasUsageStatsAccess
import java.io.File

/**
 * Temperance v2 — First-Time Android Circumvention Risk & Readiness Scanner.
 *
 * Collects a strictly read-only inventory of common Android accountability
 * bypass surfaces and evaluates it locally right away (works BEFORE linking
 * an account!). When linked, the same inventory can also be sent to
 * `POST /api/v2/audit` for AI recommendations on the Web Dashboard.
 */
object AndroidAuditScanner {

    data class AuditFinding(
        val severity: String, // "high" | "medium" | "low"
        val title: String,
        val recommendation: String,
    )

    data class LocalAuditReport(
        val overallReadiness: String, // "ready" | "moderate" | "needs_attention"
        val summary: String,
        val findings: List<AuditFinding>,
        val syncedToCloud: Boolean = false,
    )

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

    private val SYSTEM_VPN_FALSE_POSITIVES = setOf(
        "com.android.vpndialogs",
        "com.android.proxyhandler",
        "com.google.android.apps.work.clouddpc",
    )

    private val BROWSER_PACKAGES = setOf(
        "com.android.chrome", "org.mozilla.firefox", "com.brave.browser",
        "com.microsoft.emmx", "com.opera.browser", "com.opera.mini.native",
        "com.vivaldi.browser", "org.torproject.torbrowser",
        "com.duckduckgo.mobile.android", "com.sec.android.app.sbrowser",
        "com.kiwibrowser.browser", "com.ecosia.android",
    )

    private val PRIVACY_BROWSERS = setOf(
        "org.torproject.torbrowser",
        "com.duckduckgo.mobile.android",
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
        val usageAccess = hasUsageStatsAccess(context)

        val browsersFound = BROWSER_PACKAGES.filter { it in installedSet }.sorted()
        val vpnOrVaultApps = installed.filter { pkg ->
            pkg !in SYSTEM_VPN_FALSE_POSITIVES &&
                !pkg.startsWith("com.android.") &&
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
                "usage_access_granted" to usageAccess,
                "device_admin_active" to adminActive,
                "battery_optimization_exempt" to ignoringBatteryOpt,
            ),
        )
    }

    /**
     * Evaluate readiness locally with zero account or network required.
     * Returns both the raw inventory map (for optional cloud upload) and the
     * structured local report to display immediately in the app.
     */
    @Suppress("UNCHECKED_CAST")
    fun runLocalAudit(context: Context): Pair<Map<String, Any?>, LocalAuditReport> {
        val inv = collectInventory(context)
        val findings = mutableListOf<AuditFinding>()

        val perms = inv["permissions"] as? Map<String, Any?> ?: emptyMap()
        val a11yOk = perms["accessibility_connected"] == true
        val usageOk = perms["usage_access_granted"] == true
        val batteryOk = perms["battery_optimization_exempt"] == true
        val adminOk = perms["device_admin_active"] == true

        if (!a11yOk) {
            findings.add(
                AuditFinding(
                    severity = "high",
                    title = "Accessibility Reader is off",
                    recommendation = "Enable Temperance in Setup → Accessibility Reader so browser URLs and in-app context can be logged.",
                )
            )
        }
        if (!usageOk) {
            findings.add(
                AuditFinding(
                    severity = "medium",
                    title = "Usage Access not granted",
                    recommendation = "Grant Usage Access in Setup so foreground app sessions and app installs are tracked reliably.",
                )
            )
        }
        if (!batteryOk) {
            findings.add(
                AuditFinding(
                    severity = "medium",
                    title = "Battery optimization is still restricting Temperance",
                    recommendation = "Set Background Reliability to Unrestricted in Setup so Android Doze doesn't pause logging.",
                )
            )
        }
        if (!adminOk) {
            findings.add(
                AuditFinding(
                    severity = "low",
                    title = "Uninstall Protection (Device Admin) is off",
                    recommendation = "Optional: enable Uninstall Protection in Setup to add friction against impulsive removal.",
                )
            )
        }

        val rootSignals = (inv["root_indicators"] as? List<*>)?.mapNotNull { it?.toString() }.orEmpty()
        if (rootSignals.isNotEmpty()) {
            findings.add(
                AuditFinding(
                    severity = "high",
                    title = "Root / elevated privilege tools detected (${rootSignals.size})",
                    recommendation = "Found ${rootSignals.take(4).joinToString(", ")}. Root tools can bypass or kill accountability services — review with your partner.",
                )
            )
        }

        val profileCount = (inv["user_profile_count"] as? Number)?.toInt() ?: 1
        if (profileCount > 1) {
            findings.add(
                AuditFinding(
                    severity = "high",
                    title = "Multiple Android user / work profiles ($profileCount)",
                    recommendation = "Apps inside a secondary or work profile aren't visible to the primary profile's accessibility service.",
                )
            )
        }

        if (inv["samsung_secure_folder_installed"] == true) {
            findings.add(
                AuditFinding(
                    severity = "high",
                    title = "Samsung Secure Folder detected",
                    recommendation = "Secure Folder creates an isolated container outside standard accessibility logging. Discuss disabling or removing it with your partner.",
                )
            )
        }

        if (inv["usb_debugging_enabled"] == true) {
            findings.add(
                AuditFinding(
                    severity = "medium",
                    title = "USB Debugging (ADB) is enabled",
                    recommendation = "ADB can disable or uninstall apps from a computer. Turn off Developer Options once setup is finished unless needed for work.",
                )
            )
        } else if (inv["developer_options_enabled"] == true) {
            findings.add(
                AuditFinding(
                    severity = "low",
                    title = "Developer Options are enabled",
                    recommendation = "Consider turning off Developer Options after setup unless you use them for software development.",
                )
            )
        }

        val browsers = (inv["installed_browsers"] as? List<*>)?.mapNotNull { it?.toString() }.orEmpty()
        val privacyBrowsers = browsers.filter { it in PRIVACY_BROWSERS }
        if (privacyBrowsers.isNotEmpty()) {
            findings.add(
                AuditFinding(
                    severity = "medium",
                    title = "Privacy / Tor browser installed",
                    recommendation = "Found ${privacyBrowsers.joinToString(", ")}. These browsers may restrict URL/content reading — review with your partner.",
                )
            )
        }

        val vpnOrVault = (inv["vpn_privacy_and_clone_apps"] as? List<*>)?.mapNotNull { it?.toString() }.orEmpty()
            .filterNot { it in PRIVACY_BROWSERS }
        if (vpnOrVault.isNotEmpty()) {
            findings.add(
                AuditFinding(
                    severity = "medium",
                    title = "VPN, vault, or app-cloner apps found (${vpnOrVault.size})",
                    recommendation = "Review ${vpnOrVault.take(4).joinToString(", ")} with your partner; note legitimate work VPNs in your Custom AI Rules.",
                )
            )
        }

        val severities = findings.map { it.severity }.toSet()
        val readiness = when {
            "high" in severities -> "needs_attention"
            "medium" in severities -> "moderate"
            else -> "ready"
        }
        val summary = when (readiness) {
            "needs_attention" -> "Found ${findings.size} item(s), including high-priority items to address before relying on daily reports."
            "moderate" -> "Found ${findings.size} item(s) worth reviewing or tightening."
            else -> if (findings.isEmpty()) {
                "All core protections are active and no major circumvention risks were detected."
            } else {
                "Core protections look strong (${findings.size} optional tip)."
            }
        }

        return Pair(
            inv,
            LocalAuditReport(
                overallReadiness = readiness,
                summary = summary,
                findings = findings,
                syncedToCloud = false,
            ),
        )
    }
}
