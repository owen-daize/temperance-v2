package com.temperance.app.ui.screens

import android.app.admin.DevicePolicyManager
import android.content.Context
import android.provider.Settings
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.temperance.app.TemperanceApplication
import com.temperance.app.receivers.TemperanceDeviceAdminReceiver
import com.temperance.app.service.TemperanceAccessibilityService
import com.temperance.app.ui.components.BadgeKind
import com.temperance.app.ui.components.Section
import com.temperance.app.ui.components.SectionBadge
import com.temperance.app.ui.theme.Gold

/**
 * Setup screen — first-run walkthrough for permissions. On first launch this
 * is shown as a full-screen modal before the main nav. After setup it's
 * accessible from Settings > Permissions.
 */
@Composable
fun SetupScreen(
    app: TemperanceApplication,
    onOpenOverlaySettings: () -> Unit,
    onOpenAccessibilitySettings: () -> Unit,
    onOpenUsageAccessSettings: () -> Unit,
    onOpenDeviceAdminSettings: () -> Unit,
    onSetupFinished: (() -> Unit)? = null,
) {
    val context = LocalContext.current

    var refresh by remember { mutableIntStateOf(0) }
    val lifecycleOwner = androidx.compose.ui.platform.LocalLifecycleOwner.current
    androidx.compose.runtime.DisposableEffect(lifecycleOwner) {
        val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
            if (event == androidx.lifecycle.Lifecycle.Event.ON_RESUME) refresh++
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    val overlayGranted = Settings.canDrawOverlays(context)
    val accessibilityGranted = isAccessibilityEnabled(context)
    val usageGranted = hasUsageStatsAccess(context)
    val deviceAdminActive = isDeviceAdminActive(context)

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        if (onSetupFinished != null) {
            // First-launch header
            Column(Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
                Text(
                    "Welcome to Temperance",
                    style = MaterialTheme.typography.headlineMedium,
                    color = Gold,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    "Grant the permissions below to enable content monitoring and accountability features.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        // Restricted settings (Android 13+ sideloaded apps)
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.TIRAMISU) {
            Section(
                title = "0. Enable restricted settings",
                description = "Android 13+ requires you to manually allow restricted settings " +
                    "for sideloaded apps before certain permissions can be granted. " +
                    "Go to Settings > Apps > Temperance > tap the \u22ee menu > " +
                    "\"Allow restricted settings\".",
                badge = SectionBadge("REQUIRED", BadgeKind.Warn),
            ) {
                OutlinedButton(onClick = {
                    val intent = android.content.Intent(
                        android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        android.net.Uri.fromParts("package", context.packageName, null),
                    )
                    intent.flags = android.content.Intent.FLAG_ACTIVITY_NEW_TASK
                    context.startActivity(intent)
                    refresh++
                }) {
                    Text("Open App Settings")
                }
            }
        }

        Section(
            title = "1. Overlay permission",
            description = "Needed so Temperance can cover flagged content with the block " +
                "screen. Without this the app can classify text but can't stop you from " +
                "seeing it.",
            badge = grantBadge(overlayGranted),
        ) {
            OutlinedButton(onClick = { onOpenOverlaySettings(); refresh++ }) {
                Text(if (overlayGranted) "Review" else "Grant overlay permission")
            }
        }

        Section(
            title = "2. Accessibility service",
            description = "Lets Temperance read the visible text of any app you open. " +
                "This is the Android equivalent of the browser extension on desktop — " +
                "no accessibility service, no content filtering.",
            badge = grantBadge(accessibilityGranted),
        ) {
            OutlinedButton(onClick = { onOpenAccessibilitySettings(); refresh++ }) {
                Text(if (accessibilityGranted) "Review" else "Enable accessibility service")
            }
        }

        Section(
            title = "3. Usage access",
            description = "Reports which app is in the foreground and how long you've " +
                "been on it. Used for the Apps tab and for scheduling Special Blocks.",
            badge = grantBadge(usageGranted),
        ) {
            OutlinedButton(onClick = { onOpenUsageAccessSettings(); refresh++ }) {
                Text(if (usageGranted) "Review" else "Grant usage access")
            }
        }

        Section(
            title = "4. Uninstall protection",
            description = "Activating device admin prevents Temperance from being " +
                "uninstalled until you go through the authorized removal flow. This is " +
                "what makes the Locked / Moderate / Strict levels actually hold — " +
                "without it anyone who wants to bypass Temperance can just uninstall it.",
            badge = if (deviceAdminActive) SectionBadge("ACTIVE", BadgeKind.Active)
                    else SectionBadge("RECOMMENDED", BadgeKind.Warn),
        ) {
            Column {
                OutlinedButton(onClick = {
                    requestDeviceAdmin(context)
                    refresh++
                }) {
                    Text(if (deviceAdminActive) "Review device admin" else "Enable uninstall protection")
                }
                Spacer(Modifier.height(6.dp))
                Text(
                    "Maximum protection — optional: make Temperance the device owner " +
                        "via adb (adb shell dpm set-device-owner " +
                        "com.temperance.app/.receivers.TemperanceDeviceAdminReceiver). " +
                        "Device owner mode lets Temperance hard-block sideloading AND " +
                        "Play Store installs. Requires a factory-reset device.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        if (onSetupFinished != null) {
            // First-launch: show finish button
            Spacer(Modifier.height(12.dp))
            Button(
                onClick = onSetupFinished,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.primary,
                ),
            ) {
                Text(
                    "Finish Setup",
                    style = MaterialTheme.typography.titleMedium,
                )
            }
            Spacer(Modifier.height(4.dp))
            Text(
                "You can configure AI provider, partner, and other settings later from the Settings screen.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 16.dp),
            )
            Spacer(Modifier.height(16.dp))
        }
    }
}

private fun grantBadge(granted: Boolean): SectionBadge =
    if (granted) SectionBadge("GRANTED", BadgeKind.Active)
    else SectionBadge("NEEDED", BadgeKind.Warn)

internal fun isAccessibilityEnabled(context: Context): Boolean {
    val enabled = Settings.Secure.getString(
        context.contentResolver,
        Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
    ) ?: return false
    val componentName = "${context.packageName}/${TemperanceAccessibilityService::class.java.name}"
    return enabled.split(':').any { it.equals(componentName, ignoreCase = true) }
}

@Suppress("DEPRECATION")
internal fun hasUsageStatsAccess(context: Context): Boolean {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as? android.app.AppOpsManager
        ?: return false
    val mode = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
        appOps.unsafeCheckOpNoThrow(
            android.app.AppOpsManager.OPSTR_GET_USAGE_STATS,
            android.os.Process.myUid(),
            context.packageName,
        )
    } else {
        appOps.checkOpNoThrow(
            android.app.AppOpsManager.OPSTR_GET_USAGE_STATS,
            android.os.Process.myUid(),
            context.packageName,
        )
    }
    return mode == android.app.AppOpsManager.MODE_ALLOWED
}

internal fun isDeviceAdminActive(context: Context): Boolean {
    val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
        ?: return false
    return dpm.isAdminActive(TemperanceDeviceAdminReceiver.component(context))
}

private fun requestDeviceAdmin(context: Context) {
    val intent = android.content.Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN).apply {
        putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN,
            TemperanceDeviceAdminReceiver.component(context))
        putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION,
            "Enabling uninstall protection is what makes your accountability level " +
            "actually enforce. Without it, Temperance can be removed at any time.")
    }
    intent.flags = android.content.Intent.FLAG_ACTIVITY_NEW_TASK
    context.startActivity(intent)
}
