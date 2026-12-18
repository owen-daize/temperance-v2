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
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.temperance.app.TemperanceApplication
import com.temperance.app.data.WebSyncClient
import com.temperance.app.receivers.TemperanceDeviceAdminReceiver
import com.temperance.app.service.TemperanceAccessibilityService
import com.temperance.app.service.TemperanceMonitorService
import com.temperance.app.ui.components.BadgeKind
import com.temperance.app.ui.components.FieldRow
import com.temperance.app.ui.components.Section
import com.temperance.app.ui.components.SectionBadge
import com.temperance.app.ui.components.TemperanceLogoMark
import com.temperance.app.ui.theme.Amber
import com.temperance.app.ui.theme.Gold
import com.temperance.app.ui.theme.GoldDim
import com.temperance.app.ui.theme.Gray
import com.temperance.app.ui.theme.Green
import com.temperance.app.ui.theme.Navy600
import com.temperance.app.ui.theme.Navy700
import com.temperance.app.ui.theme.Navy800
import com.temperance.app.ui.theme.Navy900
import com.temperance.app.ui.theme.Red
import com.temperance.app.v2.AndroidAuditScanner
import com.temperance.shared.update.AppUpdater
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

private enum class AuthTab { SIGN_IN, CREATE_ACCOUNT }

/**
 * Temperance v2 Setup Screen — Account (Sign In / Create Account),
 * Required Android Permissions, and In-App Updates.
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
    val updater = remember {
        AppUpdater(context, "temperance", apiToken = { app.config.webSyncToken })
    }

    var refresh by remember { mutableIntStateOf(0) }
    val lifecycleOwner = androidx.compose.ui.platform.LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) refresh++
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    // Account state
    var authTab by remember { mutableStateOf(AuthTab.SIGN_IN) }
    var email by remember { mutableStateOf(app.config.userEmail ?: "") }
    var password by remember { mutableStateOf("") }
    var confirmPassword by remember { mutableStateOf("") }
    var showPassword by remember { mutableStateOf(false) }
    var deviceName by remember { mutableStateOf(Build.MODEL ?: "Android Phone") }
    var pendingVerifyUserId by remember { mutableStateOf<Int?>(null) }
    var verificationCode by remember { mutableStateOf("") }
    var authMessage by remember { mutableStateOf("") }
    var authError by remember { mutableStateOf(false) }
    var authBusy by remember { mutableStateOf(false) }
    var showSignOutDialog by remember { mutableStateOf(false) }
    var linked by remember(refresh) { mutableStateOf(!app.config.webSyncToken.isNullOrBlank()) }

    // Update state
    val currentVersion = remember { updater.getCurrentVersion() }
    var checkingUpdate by remember { mutableStateOf(false) }
    var updateMessage by remember { mutableStateOf("") }
    var updateIsError by remember { mutableStateOf(false) }
    var downloadedApk by remember { mutableStateOf<File?>(null) }
    var needsInstallPerm by remember { mutableStateOf(false) }

    // Pre-link / local Readiness Audit state
    var auditRunning by remember { mutableStateOf(false) }
    var setupAuditReport by remember { mutableStateOf<AndroidAuditScanner.LocalAuditReport?>(null) }
    var showSetupAuditDialog by remember { mutableStateOf(false) }

    // Permissions state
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
            .imePadding()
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
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    "Sign in or create an account, then grant Accessibility so daily activity syncs to your AI accountability report.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        // Step 1: Account (Sign In / Create Account / Connected Card)
        Section(
            title = "1. Temperance Account",
            description = if (linked) {
                "This phone is linked and syncing daily activity logs to your Temperance account."
            } else {
                "Sign in to an existing Temperance account or create a new one right from your phone."
            },
            badge = if (linked) SectionBadge("CONNECTED", BadgeKind.Active)
            else SectionBadge("SIGN IN", BadgeKind.Warn),
        ) {
            if (linked) {
                FieldRow("Signed in as", app.config.userEmail ?: "Linked account", Green)
                FieldRow("Device", deviceName)
                if (!app.config.partnerEmail.isNullOrBlank()) {
                    FieldRow("Partner", app.config.partnerEmail ?: "")
                }
                Spacer(Modifier.height(8.dp))
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedButton(
                        onClick = {
                            context.startActivity(
                                Intent(Intent.ACTION_VIEW, Uri.parse("https://temperance-app.vercel.app/dashboard"))
                                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                            )
                        },
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, Navy600),
                    ) {
                        Text("Web Dashboard")
                    }
                    OutlinedButton(
                        onClick = { showSignOutDialog = true },
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, Navy600),
                    ) {
                        Text("Switch Account")
                    }
                }
            } else if (pendingVerifyUserId != null) {
                // Step 1B: 6-digit email verification after Create Account
                Text(
                    "Check your email",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = Gold,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    "Enter the 6-digit verification code we sent to ${email.trim()}. Once verified, this device will link automatically.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(10.dp))
                OutlinedTextField(
                    value = verificationCode,
                    onValueChange = { if (it.length <= 6) verificationCode = it.filter(Char::isDigit) },
                    label = { Text("6-digit verification code") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(10.dp))
                Button(
                    onClick = {
                        val uid = pendingVerifyUserId ?: return@Button
                        if (verificationCode.length < 6) {
                            authError = true
                            authMessage = "Please enter the full 6-digit code."
                            return@Button
                        }
                        authBusy = true
                        authError = false
                        authMessage = "Verifying email and linking device..."
                        scope.launch {
                            val (vOk, vMsg) = webSync.verifyEmail(uid, verificationCode)
                            if (!vOk) {
                                authBusy = false
                                authError = true
                                authMessage = vMsg
                                return@launch
                            }
                            val (lOk, lMsg) = webSync.deviceLink(
                                email = email.trim(),
                                password = password,
                                deviceName = deviceName.trim().ifBlank { "Android Phone" },
                            )
                            authBusy = false
                            authError = !lOk
                            authMessage = lMsg
                            if (lOk) {
                                pendingVerifyUserId = null
                                verificationCode = ""
                                password = ""
                                confirmPassword = ""
                                linked = true
                                refresh++
                            }
                        }
                    },
                    enabled = !authBusy,
                    modifier = Modifier.fillMaxWidth().height(44.dp),
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy900),
                ) {
                    Text(if (authBusy) "Verifying..." else "Verify & Link Device", fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.height(6.dp))
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    TextButton(
                        enabled = !authBusy,
                        onClick = {
                            val uid = pendingVerifyUserId ?: return@TextButton
                            authBusy = true
                            scope.launch {
                                val (ok, msg) = webSync.resendVerificationCode(uid)
                                authBusy = false
                                authError = !ok
                                authMessage = msg
                            }
                        },
                    ) {
                        Text("Resend Code", color = Gold)
                    }
                    TextButton(
                        enabled = !authBusy,
                        onClick = {
                            pendingVerifyUserId = null
                            verificationCode = ""
                            authMessage = ""
                        },
                    ) {
                        Text("Back", color = Gray)
                    }
                }
            } else {
                // Segmented switcher: Sign In | Create Account
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(Navy900)
                        .border(1.dp, Navy600, RoundedCornerShape(10.dp))
                        .padding(3.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    AuthModePill(
                        label = "Sign In",
                        selected = authTab == AuthTab.SIGN_IN,
                        modifier = Modifier.weight(1f),
                        onClick = {
                            authTab = AuthTab.SIGN_IN
                            authMessage = ""
                            authError = false
                        },
                    )
                    AuthModePill(
                        label = "Create Account",
                        selected = authTab == AuthTab.CREATE_ACCOUNT,
                        modifier = Modifier.weight(1f),
                        onClick = {
                            authTab = AuthTab.CREATE_ACCOUNT
                            authMessage = ""
                            authError = false
                        },
                    )
                }

                Spacer(Modifier.height(10.dp))

                OutlinedTextField(
                    value = email,
                    onValueChange = { email = it },
                    label = { Text("Email") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = password,
                    onValueChange = { password = it },
                    label = { Text(if (authTab == AuthTab.CREATE_ACCOUNT) "Password (8+ characters)" else "Password") },
                    singleLine = true,
                    visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    trailingIcon = {
                        TextButton(onClick = { showPassword = !showPassword }) {
                            Text(if (showPassword) "Hide" else "Show", color = Gold, style = MaterialTheme.typography.labelSmall)
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                )

                if (authTab == AuthTab.CREATE_ACCOUNT) {
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = confirmPassword,
                        onValueChange = { confirmPassword = it },
                        label = { Text("Confirm Password") },
                        singleLine = true,
                        visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = deviceName,
                    onValueChange = { deviceName = it },
                    label = { Text("Device Name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )

                Spacer(Modifier.height(12.dp))

                if (authTab == AuthTab.SIGN_IN) {
                    Button(
                        onClick = {
                            if (email.isBlank() || password.isBlank()) {
                                authError = true
                                authMessage = "Enter your email and password."
                                return@Button
                            }
                            authBusy = true
                            authError = false
                            authMessage = "Signing in and linking device..."
                            scope.launch {
                                val (ok, msg) = webSync.deviceLink(
                                    email = email.trim(),
                                    password = password,
                                    deviceName = deviceName.trim().ifBlank { "Android Phone" },
                                )
                                authBusy = false
                                authError = !ok
                                authMessage = msg
                                if (ok) {
                                    password = ""
                                    linked = true
                                    refresh++
                                }
                            }
                        },
                        enabled = !authBusy,
                        modifier = Modifier.fillMaxWidth().height(44.dp),
                        shape = RoundedCornerShape(10.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy900),
                    ) {
                        Text(if (authBusy) "Signing In..." else "Sign In & Link Device", fontWeight = FontWeight.Bold)
                    }
                } else {
                    Button(
                        onClick = {
                            val trimmedEmail = email.trim()
                            if (trimmedEmail.isBlank() || !trimmedEmail.contains("@")) {
                                authError = true
                                authMessage = "Enter a valid email address."
                                return@Button
                            }
                            if (password.length < 8) {
                                authError = true
                                authMessage = "Password must be at least 8 characters."
                                return@Button
                            }
                            if (password != confirmPassword) {
                                authError = true
                                authMessage = "Passwords do not match."
                                return@Button
                            }
                            authBusy = true
                            authError = false
                            authMessage = "Creating your Temperance account..."
                            scope.launch {
                                val (ok, userId, msg) = webSync.registerAccount(trimmedEmail, password)
                                authBusy = false
                                authError = !ok
                                authMessage = msg
                                if (ok && userId != null) {
                                    pendingVerifyUserId = userId
                                }
                            }
                        },
                        enabled = !authBusy,
                        modifier = Modifier.fillMaxWidth().height(44.dp),
                        shape = RoundedCornerShape(10.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy900),
                    ) {
                        Text(if (authBusy) "Creating Account..." else "Create Account", fontWeight = FontWeight.Bold)
                    }
                    Spacer(Modifier.height(6.dp))
                    Text(
                        "You can add your accountability partner and configure strictness anytime on temperance-app.vercel.app.",
                        style = MaterialTheme.typography.bodySmall,
                        color = Gray,
                    )
                }
            }

            if (authMessage.isNotBlank()) {
                Spacer(Modifier.height(8.dp))
                Text(
                    authMessage,
                    style = MaterialTheme.typography.bodySmall,
                    color = if (authError) Red else Green,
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
            description = "Captures browser URLs, app titles, and on-screen context (like movie or show names inside streaming apps) for your daily AI review.",
            badge = grantBadge(accessibilityGranted),
        ) {
            OutlinedButton(
                shape = RoundedCornerShape(10.dp),
                border = BorderStroke(1.dp, Navy600),
                onClick = {
                    onOpenAccessibilitySettings()
                    refresh++
                },
            ) {
                Text(if (accessibilityGranted) "Review Accessibility" else "Enable Accessibility")
            }
        }

        // Step 3: Usage Access
        Section(
            title = "3. Usage Access",
            description = "Tracks foreground app usage and detects newly installed apps or circumvention tools.",
            badge = grantBadge(usageGranted),
        ) {
            OutlinedButton(
                shape = RoundedCornerShape(10.dp),
                border = BorderStroke(1.dp, Navy600),
                onClick = {
                    onOpenUsageAccessSettings()
                    refresh++
                },
            ) {
                Text(if (usageGranted) "Review Usage Access" else "Grant Usage Access")
            }
        }

        // Step 4: Unrestricted Battery (Prevents Android Doze from killing the logger)
        Section(
            title = "4. Background Reliability",
            description = "Keeps the Temperance daily logger running smoothly without Android putting it to sleep.",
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

        // Pre-link Device Readiness Audit (works before OR after signing in)
        Section(
            title = "Device Readiness Audit",
            description = "Run a read-only check for circumvention risks (root, extra profiles, privacy browsers, VPNs, missing permissions). Works even before linking an account.",
            badge = SectionBadge("LOCAL + AI", BadgeKind.Info),
        ) {
            OutlinedButton(
                enabled = !auditRunning,
                shape = RoundedCornerShape(10.dp),
                border = BorderStroke(1.dp, Navy600),
                onClick = {
                    auditRunning = true
                    scope.launch {
                        val (inv, localReport) = withContext(Dispatchers.IO) {
                            AndroidAuditScanner.runLocalAudit(context)
                        }
                        if (linked) {
                            val (ok, _) = webSync.uploadOnboardingAudit(inv)
                            setupAuditReport = localReport.copy(syncedToCloud = ok)
                        } else {
                            setupAuditReport = localReport
                        }
                        showSetupAuditDialog = true
                        auditRunning = false
                    }
                },
            ) {
                Text(if (auditRunning) "Scanning Phone..." else "Run Readiness Audit")
            }
        }

        setupAuditReport?.let { report ->
            ReadinessAuditReportCard(report = report, linked = linked)
        }

        // Step 6: App Updates (GitHub Releases + Self-Hosted fallback)
        Section(
            title = "App Updates",
            description = "Checks for new Temperance Android releases and installs updates directly in-app.",
            badge = SectionBadge("v$currentVersion", BadgeKind.Info),
        ) {
            FieldRow("Installed version", "v$currentVersion")
            Spacer(Modifier.height(8.dp))
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedButton(
                    enabled = !checkingUpdate,
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, Navy600),
                    modifier = Modifier.weight(1f),
                    onClick = {
                        checkingUpdate = true
                        updateIsError = false
                        needsInstallPerm = false
                        updateMessage = "Checking for updates..."
                        scope.launch {
                            val result = withContext(Dispatchers.IO) {
                                updater.checkAndDownload(autoLaunchInstall = true)
                            }
                            checkingUpdate = false
                            when (result) {
                                is AppUpdater.UpdateResult.UpToDate -> {
                                    updateIsError = false
                                    downloadedApk = null
                                    updateMessage = "You're up to date (v${result.currentVersion})."
                                }
                                is AppUpdater.UpdateResult.Downloaded -> {
                                    updateIsError = false
                                    downloadedApk = result.apkFile
                                    updateMessage = "Downloaded v${result.latestVersion} — installer opened."
                                }
                                is AppUpdater.UpdateResult.NeedsInstallPermission -> {
                                    updateIsError = false
                                    downloadedApk = result.apkFile
                                    needsInstallPerm = true
                                    updateMessage = "Downloaded v${result.latestVersion}. Allow \"Install unknown apps\" for Temperance, then tap Install."
                                }
                                is AppUpdater.UpdateResult.Error -> {
                                    updateIsError = true
                                    updateMessage = result.message
                                }
                            }
                        }
                    },
                ) {
                    Text(if (checkingUpdate) "Checking..." else "Check for Updates")
                }

                if (needsInstallPerm) {
                    Button(
                        shape = RoundedCornerShape(10.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy900),
                        onClick = { updater.openInstallUnknownAppsSettings() },
                    ) {
                        Text("Allow Installs", fontWeight = FontWeight.Bold)
                    }
                } else if (downloadedApk != null) {
                    Button(
                        shape = RoundedCornerShape(10.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy900),
                        onClick = { downloadedApk?.let { updater.launchInstaller(it) } },
                    ) {
                        Text("Install", fontWeight = FontWeight.Bold)
                    }
                }
            }
            if (updateMessage.isNotBlank()) {
                Spacer(Modifier.height(8.dp))
                Text(
                    updateMessage,
                    style = MaterialTheme.typography.bodySmall,
                    color = when {
                        updateIsError -> Red
                        needsInstallPerm -> Amber
                        else -> Green
                    },
                )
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

    if (showSignOutDialog) {
        AlertDialog(
            onDismissRequest = { showSignOutDialog = false },
            title = { Text("Switch Account?") },
            text = {
                Text(
                    "Signing out unlinks this phone from ${app.config.userEmail ?: "your account"} until you sign back in.",
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showSignOutDialog = false
                        authBusy = true
                        scope.launch {
                            // Flush buffered events and alert accountability partner BEFORE unlinking
                            try {
                                TemperanceMonitorService.currentLogger?.flushToServer()
                            } catch (_: Exception) {}
                            try {
                                webSync.reportLoggingState(
                                    "stop_by_user",
                                    "User signed out / switched account on Android",
                                )
                            } catch (_: Exception) {}
                            webSync.unlinkAccount()
                            TemperanceMonitorService.currentLogger?.clearQueue()
                            authBusy = false
                            linked = false
                            authMessage = "Signed out (partner notified). Sign in or create an account below."
                            authError = false
                            refresh++
                        }
                    },
                ) {
                    Text("Sign Out", color = Red, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showSignOutDialog = false }) {
                    Text("Cancel")
                }
            },
        )
    }

    if (showSetupAuditDialog) {
        setupAuditReport?.let { report ->
            ReadinessAuditDialog(
                report = report,
                linked = linked,
                onDismiss = { showSetupAuditDialog = false },
            )
        }
    }
}

@Composable
private fun AuthModePill(
    label: String,
    selected: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(8.dp))
            .background(if (selected) GoldDim else Color.Transparent)
            .border(
                width = 1.dp,
                color = if (selected) Gold.copy(alpha = 0.45f) else Color.Transparent,
                shape = RoundedCornerShape(8.dp),
            )
            .clickable(onClick = onClick)
            .padding(vertical = 9.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            style = MaterialTheme.typography.labelLarge,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            color = if (selected) Gold else Gray,
        )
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
