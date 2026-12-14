package com.temperance.app.ui.screens

import android.content.Intent
import android.net.Uri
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
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.temperance.app.TemperanceApplication
import com.temperance.app.data.WebSyncClient
import com.temperance.app.service.TemperanceAccessibilityService
import com.temperance.app.service.TemperanceMonitorService
import com.temperance.app.ui.components.BadgeKind
import com.temperance.app.ui.components.FieldRow
import com.temperance.app.ui.components.Section
import com.temperance.app.ui.components.SectionBadge
import com.temperance.app.ui.theme.Green
import com.temperance.app.v2.AndroidAuditScanner
import kotlinx.coroutines.launch

/**
 * Temperance v2 Dashboard — Passive Daily Logger status, readiness audit,
 * web dashboard link, and voluntary End/Resume Logging (with immediate partner alert).
 */
@Composable
fun DashboardScreen(app: TemperanceApplication) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val webSync = remember { WebSyncClient(app.config) }

    var isStopped by remember {
        mutableStateOf(TemperanceMonitorService.currentLogger?.isStoppedByUser == true)
    }
    var statusMessage by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var showStopDialog by remember { mutableStateOf(false) }
    var stopReason by remember { mutableStateOf("") }
    var showExemptDialog by remember { mutableStateOf(false) }
    var exemptPkg by remember { mutableStateOf("") }
    var exemptReason by remember { mutableStateOf("") }

    val a11yConnected = TemperanceAccessibilityService.current != null
    val linked = !app.config.webSyncToken.isNullOrBlank()

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Section(
            title = "Daily Accountability Logger (v2)",
            description = "Quietly logs activity & on-device OCR text for your once-daily high-reasoning AI review.",
            badge = SectionBadge(
                if (isStopped) "Stopped" else "Active",
                if (isStopped) BadgeKind.DANGER else BadgeKind.OK,
            ),
        ) {
            Text(
                if (isStopped) "Logging stopped by user (partner alerted)" else "Logging active",
                style = MaterialTheme.typography.titleMedium,
                color = if (isStopped) MaterialTheme.colorScheme.error else Green,
            )
            Spacer(Modifier.height(8.dp))
            FieldRow("Account linked", if (linked) "Yes" else "Not linked (open Setup)")
            FieldRow("Accessibility reader", if (a11yConnected) "Connected" else "Disconnected")
            FieldRow("Partner", app.config.partnerEmail ?: "Manage on Web Dashboard")
        }

        Section(
            title = "Actions",
            description = "Daily reports, strictness tiers, custom watch-outs, and partner AI memory live on the web dashboard.",
        ) {
            Button(
                onClick = {
                    val intent = Intent(
                        Intent.ACTION_VIEW,
                        Uri.parse("https://temperance-app.vercel.app/dashboard"),
                    )
                    context.startActivity(intent)
                },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Open Web Dashboard")
            }

            Spacer(Modifier.height(8.dp))

            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedButton(
                    enabled = !busy,
                    onClick = {
                        busy = true
                        statusMessage = "Syncing buffered activity…"
                        scope.launch {
                            val count = TemperanceMonitorService.currentLogger?.flushToServer() ?: 0
                            statusMessage = "Synced $count queued event(s)."
                            busy = false
                        }
                    },
                    modifier = Modifier.weight(1f),
                ) {
                    Text("Sync Now")
                }

                OutlinedButton(
                    enabled = !busy,
                    onClick = {
                        busy = true
                        statusMessage = "Running device readiness scan…"
                        scope.launch {
                            val inv = AndroidAuditScanner.collectInventory(context)
                            val (ok, msg) = webSync.uploadOnboardingAudit(inv)
                            statusMessage = if (ok) {
                                "Readiness audit complete! View findings on the Web Dashboard."
                            } else {
                                "Audit failed: $msg"
                            }
                            busy = false
                        }
                    },
                    modifier = Modifier.weight(1f),
                ) {
                    Text("Run Readiness Audit")
                }
            }

            Spacer(Modifier.height(10.dp))

            OutlinedButton(
                enabled = !busy,
                onClick = { showExemptDialog = true },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Exempt an App (Notifies Partner)")
            }

            Spacer(Modifier.height(10.dp))

            if (!isStopped) {
                OutlinedButton(
                    enabled = !busy,
                    onClick = { showStopDialog = true },
                    colors = ButtonDefaults.outlinedButtonColors(
                        contentColor = MaterialTheme.colorScheme.error,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("End Logging (Alerts Partner Immediately)")
                }
            } else {
                Button(
                    enabled = !busy,
                    onClick = {
                        busy = true
                        scope.launch {
                            TemperanceMonitorService.currentLogger?.resumeLogging()
                                ?: webSync.reportLoggingState("resume", "")
                            isStopped = false
                            statusMessage = "Logging resumed."
                            busy = false
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Resume Logging")
                }
            }

            if (statusMessage.isNotBlank()) {
                Spacer(Modifier.height(8.dp))
                Text(
                    statusMessage,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }

    if (showStopDialog) {
        AlertDialog(
            onDismissRequest = { showStopDialog = false },
            title = { Text("End Activity Logging?") },
            text = {
                Column {
                    Text(
                        "Your accountability partner will receive an IMMEDIATE alert via Push and/or Email, " +
                            "and this pause will be recorded in today's daily report.",
                    )
                    Spacer(Modifier.height(10.dp))
                    OutlinedTextField(
                        value = stopReason,
                        onValueChange = { stopReason = it },
                        label = { Text("Optional note for partner") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showStopDialog = false
                        busy = true
                        scope.launch {
                            TemperanceMonitorService.currentLogger?.stopLoggingByUser(stopReason)
                                ?: webSync.reportLoggingState("stop_by_user", stopReason)
                            isStopped = true
                            stopReason = ""
                            statusMessage = "Logging stopped. Immediate alert sent to partner."
                            busy = false
                        }
                    },
                ) {
                    Text("End Logging", color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = {
                TextButton(onClick = { showStopDialog = false }) {
                    Text("Cancel")
                }
            },
        )
    }

    if (showExemptDialog) {
        AlertDialog(
            onDismissRequest = { showExemptDialog = false },
            title = { Text("Exempt an App") },
            text = {
                Column {
                    Text(
                        "Exempted apps skip text & OCR capture. Your accountability partner will be notified immediately.",
                    )
                    Spacer(Modifier.height(10.dp))
                    OutlinedTextField(
                        value = exemptPkg,
                        onValueChange = { exemptPkg = it },
                        label = { Text("App name or package (e.g. com.bank.app)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = exemptReason,
                        onValueChange = { exemptReason = it },
                        label = { Text("Optional reason for partner") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        val pkg = exemptPkg.trim()
                        if (pkg.isBlank()) return@TextButton
                        showExemptDialog = false
                        busy = true
                        scope.launch {
                            val (ok, msg) = webSync.addAppExemption(pkg, pkg, exemptReason)
                            statusMessage = if (ok) "Exempted $pkg — partner notified." else "Failed: $msg"
                            exemptPkg = ""
                            exemptReason = ""
                            busy = false
                        }
                    },
                ) {
                    Text("Exempt & Notify Partner")
                }
            },
            dismissButton = {
                TextButton(onClick = { showExemptDialog = false }) {
                    Text("Cancel")
                }
            },
        )
    }
}
