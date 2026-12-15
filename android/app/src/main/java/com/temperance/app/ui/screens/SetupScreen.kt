package com.temperance.app.ui.screens

import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.temperance.app.TemperanceApplication
import com.temperance.app.data.WebSyncClient
import com.temperance.app.receivers.TemperanceDeviceAdminReceiver
import com.temperance.app.service.TemperanceAccessibilityService
import com.temperance.app.ui.components.BadgeKind
import com.temperance.app.ui.components.FieldRow
import com.temperance.app.ui.components.Section
import com.temperance.app.ui.components.SectionBadge
import com.temperance.app.ui.components.TemperanceLogoMark
import com.temperance.app.ui.theme.Gold
import com.temperance.app.ui.theme.Green
import com.temperance.app.ui.theme.Navy600
import com.temperance.app.ui.theme.Navy900
import com.temperance.app.ui.theme.Red
import kotlinx.coroutines.launch

/**
 * Temperance v2 Setup Screen — Account Linking + Required Android Permissions.
 * Shown as first-launch walkthrough and always accessible via the Setup tab.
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
    val scope = rememberCoroutineScope()
    val webSync = remember { WebSyncClient(app.config) }

    var refresh by remember { mutableIntStateOf(0) }
    val lifecycleOwner = androidx.compose.ui.platform.LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) refresh++
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    var email by remember { mutableStateOf(app.config.userEmail ?: "") }
    var password by remember { mutableStateOf("") }
    var deviceName by remember { mutableStateOf(Build.MODEL ?: "Android Phone") }
    var linkStatus by remember { mutableStateOf("") }
    var linking by remember { mutableStateOf(false) }
    var linked by remember(refresh) { mutableStateOf(!app.config.webSyncToken.isNullOrBlank()) }

    val accessibilityGranted = remember(refresh) { isAccessibilityEnabled(context) }
    val usageGranted = remember(refresh) { hasUsageStatsAccess(context) }
    val batteryUnrestricted = remember(refresh) { isIgnoringBatteryOptimizations(context) }
    val deviceAdminActive = remember(refresh) { isDeviceAdminActive(context) }
    val deviceAdminLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { refresh++ }

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(top = 12.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (onSetupFinished != null) {
            Column(Modifier.padding(horizontal = 18.dp, vertical = 8.dp)) {
                TemperanceLogoMark(44.dp)
                Spacer(Modifier.height(10.dp))
                Text(
                    "Welcome to Temperance",
                    style = MaterialTheme.typography.headlineMedium,
                    color = Gold,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    "Link your Temperance account and grant the permissions below to start quiet daily logging.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        // Step 1: Account Link
        Section(
            title = "1. Link Temperance Account",
            description = "Sign in once so this phone syncs daily activity and receives your exemption & privacy settings.",
            badge = if (linked) SectionBadge("LINKED", BadgeKind.Active) else SectionBadge("NEEDED", BadgeKind.Warn),
        ) {
            if (linked && linkStatus.isBlank()) {
                FieldRow("Signed in as", app.config.userEmail ?: "Linked account", Green)
                FieldRow("Partner", app.config.partnerEmail ?: "Set on Web Dashboard")
                Spacer(Modifier.height(10.dp))
            }

            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                label = { Text("Account Email") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = password,
                onValueChange = { password = it },
                label = { Text("Password") },
                singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = deviceName,
                onValueChange = { deviceName = it },
                label = { Text("Device Name") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(10.dp))

            Button(
                enabled = !linking && email.isNotBlank() && password.isNotBlank(),
                colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy900),
                shape = RoundedCornerShape(10.dp),
                onClick = {
                    linking = true
                    linkStatus = "Linking device…"
                    scope.launch {
                        val (ok, msg) = webSync.deviceLink(email.trim(), password, deviceName.trim().ifBlank { "Android Phone" })
                        linked = ok || !app.config.webSyncToken.isNullOrBlank()
                        linkStatus = if (ok) msg else "Error: $msg"
                        if (ok) password = ""
                        linking = false
                    }
                },
                modifier = Modifier.fillMaxWidth().height(44.dp),
            ) {
                Text(if (linked) "Relink Device" else "Sign In & Link Device", fontWeight = FontWeight.Bold)
            }

            if (linkStatus.isNotBlank()) {
                Spacer(Modifier.height(8.dp))
                Text(
                    linkStatus,
                    style = MaterialTheme.typography.bodySmall,
                    color = if (linkStatus.startsWith("Error:")) Red else Green,
                )
            }
        }

        // Restricted settings note (Android 13+ sideloaded APKs)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !accessibilityGranted) {
            Section(
                title = "Restricted Settings (Sideloaded APK)",
                description = "1) Tap Enable Accessibility below and tap Temperance once — Android will show a \"Restricted setting\" popup (tap OK).\n" +
                    "2) Come back here and tap Open App Info → tap the ⋮ menu (top right) → \"Allow restricted settings\".\n" +
                    "3) Return to Accessibility and turn Temperance on.",
                badge = SectionBadge("TIP", BadgeKind.Info),
            ) {
                OutlinedButton(
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, Navy600),
                    onClick = {
                        val intent = Intent(
                            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.fromParts("package", context.packageName, null),
                        ).apply { flags = Intent.FLAG_ACTIVITY_NEW_TASK }
                        context.startActivity(intent)
                    },
                ) {
                    Text("Open App Info")
                }
            }
        }

        // Step 2: Accessibility Service (Required for URLs, App Text, and On-Device OCR)
        Section(
            title = "2. Accessibility Reader",
            description = "Reads browser URLs, app titles, and runs offline on-device ML Kit OCR inside media apps (zero screenshots saved or uploaded).",
            badge = grantBadge(accessibilityGranted),
        ) {
            OutlinedButton(
                shape = RoundedCornerShape(10.dp),
                border = BorderStroke(1.dp, Navy600),
                onClick = { onOpenAccessibilitySettings(); refresh++ },
            ) {
                Text(if (accessibilityGranted) "Review Accessibility" else "Enable Accessibility Service")
            }
        }

        // Step 3: Usage Access
        Section(
            title = "3. Usage Access",
            description = "Helps track active foreground apps and powers the First-Time Readiness Audit.",
            badge = grantBadge(usageGranted),
        ) {
            OutlinedButton(
                shape = RoundedCornerShape(10.dp),
                border = BorderStroke(1.dp, Navy600),
                onClick = { onOpenUsageAccessSettings(); refresh++ },
            ) {
                Text(if (usageGranted) "Review Usage Access" else "Grant Usage Access")
            }
        }

        // Step 4: Battery Optimization Exemption
        Section(
            title = "4. Keep Logger Running (Battery)",
            description = "Excludes Temperance from Android battery killers so your daily logs sync reliably all day.",
            badge = if (batteryUnrestricted) SectionBadge("UNRESTRICTED", BadgeKind.Active)
            else SectionBadge("RECOMMENDED", BadgeKind.Warn),
        ) {
            OutlinedButton(
                shape = RoundedCornerShape(10.dp),
                border = BorderStroke(1.dp, Navy600),
                onClick = {
                    val intent = Intent(
                        Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                        Uri.parse("package:${context.packageName}"),
                    ).apply { flags = Intent.FLAG_ACTIVITY_NEW_TASK }
                    try {
                        context.startActivity(intent)
                    } catch (_: Exception) {
                        context.startActivity(
                            Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                                .apply { flags = Intent.FLAG_ACTIVITY_NEW_TASK },
                        )
                    }
                    refresh++
                },
            ) {
                Text(if (batteryUnrestricted) "Review Battery Setting" else "Allow Unrestricted Background")
            }
        }

        // Step 5: Uninstall Protection (Device Admin)
        Section(
            title = "5. Uninstall Protection (Optional)",
            description = "Activating Device Admin adds friction against impulsive uninstallation and alerts your partner if disabled.",
            badge = if (deviceAdminActive) SectionBadge("ACTIVE", BadgeKind.Active)
            else SectionBadge("OPTIONAL", BadgeKind.Info),
        ) {
            OutlinedButton(
                shape = RoundedCornerShape(10.dp),
                border = BorderStroke(1.dp, Navy600),
                onClick = {
                    if (deviceAdminActive) {
                        onOpenDeviceAdminSettings()
                        refresh++
                    } else {
                        deviceAdminLauncher.launch(buildDeviceAdminIntent(context))
                    }
                },
            ) {
                Text(if (deviceAdminActive) "Review Device Admin" else "Enable Uninstall Protection")
            }
        }

        if (onSetupFinished != null) {
            Spacer(Modifier.height(8.dp))
            Button(
                onClick = onSetupFinished,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp)
                    .height(48.dp),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy900),
            ) {
                Text("Continue to Temperance", fontWeight = FontWeight.Bold)
            }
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
    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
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

internal fun isIgnoringBatteryOptimizations(context: Context): Boolean {
    val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return false
    return pm.isIgnoringBatteryOptimizations(context.packageName)
}

internal fun isDeviceAdminActive(context: Context): Boolean {
    val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
        ?: return false
    return dpm.isAdminActive(TemperanceDeviceAdminReceiver.component(context))
}

private fun buildDeviceAdminIntent(context: Context): Intent =
    Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN).apply {
        putExtra(
            DevicePolicyManager.EXTRA_DEVICE_ADMIN,
            TemperanceDeviceAdminReceiver.component(context),
        )
        putExtra(
            DevicePolicyManager.EXTRA_ADD_EXPLANATION,
            "Helps prevent impulsive uninstallation of Temperance.",
        )
    }
