package com.temperance.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.temperance.app.TemperanceApplication
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import com.temperance.app.ui.components.BadgeKind
import com.temperance.app.ui.components.FieldRow
import com.temperance.app.ui.components.Section
import com.temperance.app.ui.components.SectionBadge
import com.temperance.app.ui.theme.Gold

/**
 * Expanded Settings screen. Merges the old Setup tab's AI/partner config
 * with theme, permissions, and advanced settings.
 */
@Composable
fun SettingsScreen(
    app: TemperanceApplication,
    onOpenOverlaySettings: (() -> Unit)? = null,
    onOpenAccessibilitySettings: (() -> Unit)? = null,
    onOpenUsageAccessSettings: (() -> Unit)? = null,
    onOpenDeviceAdminSettings: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    @Suppress("UNUSED_VALUE")
    var refresh by remember { mutableStateOf(0) }
    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        // ---- AI Provider ----
        Section(
            title = "AI provider",
            description = "Temperance uses an LLM to classify visible text. You bring " +
                "your own API key so no one else sees what's on your screen.",
        ) {
            AIConfigForm(app)
        }

        // ---- Account / Sync ----
        Section(
            title = "Account & sync",
            description = "Connect to the web dashboard to sync events and enable " +
                "partner accountability features.",
        ) {
            AccountForm(app)
        }

        // ---- Theme ----
        Section(
            title = "Theme",
            description = "Choose how the app looks.",
        ) {
            ThemePicker(app)
        }

        // ---- Time format ----
        Section(
            title = "Time format",
            description = "Choose between 12-hour and 24-hour clock.",
        ) {
            TimeFormatPicker(app)
        }

        // ---- Permissions ----
        if (onOpenOverlaySettings != null) {
            val overlayGranted = android.provider.Settings.canDrawOverlays(context)
            val accessibilityGranted = isAccessibilityEnabled(context)
            val usageGranted = hasUsageStatsAccess(context)
            val deviceAdminActive = isDeviceAdminActive(context)

            Section(
                title = "Permissions",
                description = "System permissions required for content monitoring.",
            ) {
                PermissionRow("Overlay", overlayGranted) {
                    onOpenOverlaySettings(); refresh++
                }
                PermissionRow("Accessibility service", accessibilityGranted) {
                    onOpenAccessibilitySettings?.invoke(); refresh++
                }
                PermissionRow("Usage access", usageGranted) {
                    onOpenUsageAccessSettings?.invoke(); refresh++
                }
                PermissionRow("Device admin (uninstall protection)", deviceAdminActive) {
                    requestDeviceAdminFromSettings(context); refresh++
                }
            }
        }

        // ---- Advanced ----
        Section(
            title = "Advanced",
            description = "Experimental features.",
        ) {
            var deepVision by remember { mutableStateOf(app.config.deepVisionEnabled) }
            var gateInstalls by remember { mutableStateOf(app.config.gateAppInstalls) }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Deep vision (periodic screenshots)", modifier = Modifier.weight(1f))
                Switch(checked = deepVision, onCheckedChange = {
                    deepVision = it; app.config.deepVisionEnabled = it
                })
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Challenge-gate installs", modifier = Modifier.weight(1f))
                Switch(checked = gateInstalls, onCheckedChange = {
                    gateInstalls = it; app.config.gateAppInstalls = it
                })
            }
        }

        // ---- About ----
        Section(title = "About", description = null) {
            FieldRow("Package", "com.temperance.app")
            FieldRow("Web dashboard", "temperance-app.vercel.app")
            UpdateCheckRow(app)
        }
    }
}

@Composable
private fun AIConfigForm(app: TemperanceApplication) {
    var provider by remember { mutableStateOf(app.config.aiProvider) }
    var apiKey by remember { mutableStateOf(app.config.aiApiKey.orEmpty()) }
    var model by remember { mutableStateOf(app.config.aiModel) }
    var baseUrl by remember { mutableStateOf(app.config.aiBaseUrl.orEmpty()) }
    val scope = rememberCoroutineScope()
    var testResult by remember { mutableStateOf<String?>(null) }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Provider:", style = MaterialTheme.typography.labelLarge)
        Row(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            listOf(
                "gemini" to "Gemini",
                "anthropic" to "Anthropic",
                "openai" to "OpenAI",
                "custom" to "Custom",
            ).forEach { (id, label) ->
                FilterChip(
                    selected = provider == id,
                    onClick = {
                        provider = id
                        app.config.aiProvider = id
                        // Set default model for the new provider
                        val defaultModel = com.temperance.app.ai.AIProvider.defaultModelFor(id)
                        model = defaultModel
                        app.config.aiModel = defaultModel
                        testResult = null
                    },
                    label = { Text(label, style = MaterialTheme.typography.labelSmall) },
                )
            }
        }
        OutlinedTextField(
            value = apiKey,
            onValueChange = { apiKey = it; app.config.aiApiKey = it; testResult = null },
            label = { Text("API key") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
            visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation(),
        )
        OutlinedTextField(
            value = model,
            onValueChange = { model = it; app.config.aiModel = it; testResult = null },
            label = { Text("Model") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        if (provider == "custom") {
            OutlinedTextField(
                value = baseUrl,
                onValueChange = { baseUrl = it; app.config.aiBaseUrl = it; testResult = null },
                label = { Text("Base URL (e.g. https://api.groq.com/openai/v1)") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            OutlinedButton(onClick = {
                testResult = "Testing..."
                scope.launch(Dispatchers.IO) {
                    val ai = com.temperance.app.ai.AIProvider(app.config)
                    val (ok, msg) = ai.testConnection()
                    withContext(Dispatchers.Main) {
                        testResult = if (ok) "OK: $msg" else "Failed: $msg"
                    }
                }
            }) { Text("Test connection") }
            testResult?.let { result ->
                Text(
                    result,
                    style = MaterialTheme.typography.bodySmall,
                    color = if (result.startsWith("OK")) com.temperance.app.ui.theme.Green
                            else MaterialTheme.colorScheme.error,
                )
            }
        }
    }
}

@Composable
private fun AccountForm(app: TemperanceApplication) {
    val isLinked = !app.config.webSyncToken.isNullOrBlank()
    var email by remember { mutableStateOf(app.config.userEmail.orEmpty()) }
    var password by remember { mutableStateOf("") }
    var loginStatus by remember { mutableStateOf<String?>(null) }
    var isLoading by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (isLinked) {
            // Already connected
            FieldRow("Status", "Connected")
            FieldRow("Email", app.config.userEmail ?: "—")
            FieldRow("Partner", app.config.partnerEmail ?: "— not set —")
            OutlinedButton(onClick = {
                app.config.webSyncToken = null
                app.config.userEmail = null
                app.config.partnerEmail = null
                email = ""
                password = ""
                loginStatus = "Disconnected"
            }) { Text("Disconnect") }
        } else {
            // Login form
            OutlinedTextField(
                value = email,
                onValueChange = { email = it; loginStatus = null },
                label = { Text("Email") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = password,
                onValueChange = { password = it; loginStatus = null },
                label = { Text("Password") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation(),
            )
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Button(
                    onClick = {
                        if (email.isBlank() || password.isBlank()) {
                            loginStatus = "Enter email and password"
                            return@Button
                        }
                        isLoading = true
                        loginStatus = "Signing in..."
                        scope.launch(Dispatchers.IO) {
                            val client = com.temperance.app.data.WebSyncClient(app.config)
                            val deviceName = "Android (${
                                java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.getDefault())
                                    .format(java.util.Date())
                            })"
                            val (ok, msg) = client.deviceLink(email, password, deviceName)
                            withContext(Dispatchers.Main) {
                                loginStatus = msg
                                isLoading = false
                            }
                        }
                    },
                    enabled = !isLoading,
                ) { Text("Sign In") }
                loginStatus?.let { status ->
                    Text(
                        status,
                        style = MaterialTheme.typography.bodySmall,
                        color = if (status.startsWith("Connected")) com.temperance.app.ui.theme.Green
                                else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            Text(
                "Sign in with your temperance-app.vercel.app account to sync events " +
                    "and enable partner accountability.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun ThemePicker(app: TemperanceApplication) {
    var mode by remember { mutableStateOf(app.config.themeMode) }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf("system" to "System", "dark" to "Dark", "light" to "Light").forEach { (id, label) ->
            FilterChip(
                selected = mode == id,
                onClick = {
                    mode = id
                    app.config.themeMode = id
                },
                label = { Text(label) },
            )
        }
    }
    Spacer(Modifier.height(4.dp))
    Text(
        when (mode) {
            "dark" -> "Always use dark theme."
            "light" -> "Always use light theme."
            else -> "Follow your device's dark/light setting."
        },
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

@Composable
private fun TimeFormatPicker(app: TemperanceApplication) {
    var use24h by remember { mutableStateOf(app.config.use24HourTime) }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf(false to "12-hour", true to "24-hour").forEach { (is24, label) ->
            FilterChip(
                selected = use24h == is24,
                onClick = {
                    use24h = is24
                    app.config.use24HourTime = is24
                },
                label = { Text(label) },
            )
        }
    }
    Spacer(Modifier.height(4.dp))
    Text(
        if (use24h) "Times shown as 14:30" else "Times shown as 2:30 PM",
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

@Composable
private fun UpdateCheckRow(app: TemperanceApplication) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var status by remember { mutableStateOf<String?>(null) }

    Row(
        Modifier.fillMaxWidth().padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        OutlinedButton(onClick = {
            status = "Checking..."
            scope.launch(Dispatchers.IO) {
                val updater = com.temperance.shared.update.AppUpdater(
                    context, "temperance", apiToken = { app.config.webSyncToken }
                )
                val found = updater.checkAndUpdate()
                withContext(Dispatchers.Main) {
                    status = if (found) "Update found — check notifications"
                             else "You're up to date"
                }
            }
        }) { Text("Check for updates") }
        status?.let { result ->
            Text(
                result,
                style = MaterialTheme.typography.bodySmall,
                color = if (result.startsWith("You're")) com.temperance.app.ui.theme.Green
                        else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun PermissionRow(name: String, granted: Boolean, onGrant: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(name, style = MaterialTheme.typography.bodyMedium)
        }
        if (granted) {
            Text(
                "Granted",
                style = MaterialTheme.typography.labelSmall,
                color = com.temperance.app.ui.theme.Green,
            )
        } else {
            OutlinedButton(onClick = onGrant) {
                Text("Grant", style = MaterialTheme.typography.labelSmall)
            }
        }
    }
}

private fun requestDeviceAdminFromSettings(context: android.content.Context) {
    val intent = android.content.Intent(
        android.app.admin.DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN
    ).apply {
        putExtra(
            android.app.admin.DevicePolicyManager.EXTRA_DEVICE_ADMIN,
            com.temperance.app.receivers.TemperanceDeviceAdminReceiver.component(context)
        )
        putExtra(
            android.app.admin.DevicePolicyManager.EXTRA_ADD_EXPLANATION,
            "Enabling uninstall protection prevents Temperance from being removed."
        )
        flags = android.content.Intent.FLAG_ACTIVITY_NEW_TASK
    }
    context.startActivity(intent)
}
