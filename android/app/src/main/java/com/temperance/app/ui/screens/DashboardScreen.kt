package com.temperance.app.ui.screens

import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.temperance.app.TemperanceApplication
import com.temperance.app.data.WebSyncClient
import com.temperance.app.service.TemperanceAccessibilityService
import com.temperance.app.service.TemperanceMonitorService
import com.temperance.app.ui.components.BadgeKind
import com.temperance.app.ui.components.FieldRow
import com.temperance.app.ui.components.KpiTile
import com.temperance.app.ui.components.Section
import com.temperance.app.ui.components.SectionBadge
import com.temperance.app.ui.theme.Amber
import com.temperance.app.ui.theme.AmberBg
import com.temperance.app.ui.theme.Gold
import com.temperance.app.ui.theme.Green
import com.temperance.app.ui.theme.GreenBg
import com.temperance.app.ui.theme.Navy600
import com.temperance.app.ui.theme.Navy700
import com.temperance.app.ui.theme.Navy900
import com.temperance.app.ui.theme.Red
import com.temperance.app.ui.theme.RedBg
import com.temperance.app.ui.theme.RedBtn
import com.temperance.app.v2.AndroidAuditScanner
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Temperance v2 Overview Screen — mirrors the sleek desktop & web dashboard.
 */
@Composable
fun DashboardScreen(
    app: TemperanceApplication,
    isStopped: Boolean,
    onStoppedChanged: (Boolean) -> Unit,
    onGoToSetup: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val webSync = remember { WebSyncClient(app.config) }

    var statusMessage by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var showStopDialog by remember { mutableStateOf(false) }
    var stopReason by remember { mutableStateOf("") }
    var auditReport by remember { mutableStateOf<AndroidAuditScanner.LocalAuditReport?>(null) }
    var showAuditDialog by remember { mutableStateOf(false) }

    val a11yConnected = TemperanceAccessibilityService.current != null
    val linked = !app.config.webSyncToken.isNullOrBlank()
    val logger = TemperanceMonitorService.currentLogger
    val queuedCount by (logger?.queuedCountFlow?.collectAsState() ?: remember { mutableStateOf(0) })
    val lastSyncMs by (logger?.lastSyncMsFlow?.collectAsState() ?: remember { mutableStateOf(0L) })
    val lastSyncLabel = remember(lastSyncMs, statusMessage) {
        if (lastSyncMs <= 0L) "Never"
        else SimpleDateFormat("h:mm a", Locale.getDefault()).format(Date(lastSyncMs))
    }

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(top = 12.dp, bottom = 20.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        // 3-Tile KPI Row matching Desktop UI
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            KpiTile(
                label = "Account",
                value = if (linked) "Linked" else "Unlinked",
                valueColor = if (linked) Green else Amber,
                modifier = Modifier.weight(1f),
            )
            KpiTile(
                label = "Reader",
                value = if (a11yConnected) "Active" else "Off",
                valueColor = if (a11yConnected) Green else Red,
                modifier = Modifier.weight(1f),
            )
            KpiTile(
                label = "Last Sync",
                value = lastSyncLabel,
                modifier = Modifier.weight(1f),
            )
        }

        // Device & Sync Card
        Section(
            title = Build.MODEL ?: "Android Device",
            description = "Quietly logs browser, app, and on-device OCR text for your single daily AI review. Zero screenshots uploaded.",
            badge = SectionBadge(
                when {
                    !linked -> "Unlinked"
                    isStopped -> "Paused"
                    else -> "Active"
                },
                when {
                    !linked -> BadgeKind.Warn
                    isStopped -> BadgeKind.Danger
                    else -> BadgeKind.Active
                },
            ),
        ) {
            FieldRow("Account", app.config.userEmail ?: "Not linked yet", if (linked) MaterialTheme.colorScheme.onSurface else Amber)
            FieldRow("Partner", app.config.partnerEmail ?: "Manage on Web Dashboard")
            FieldRow("Queued events", queuedCount.toString())

            Spacer(Modifier.height(12.dp))

            if (!linked || !a11yConnected) {
                Button(
                    onClick = onGoToSetup,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Gold,
                        contentColor = Navy900,
                    ),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth().height(44.dp),
                ) {
                    Text(
                        if (!linked) "Complete Account Setup" else "Enable Accessibility Reader",
                        fontWeight = FontWeight.Bold,
                    )
                }
                Spacer(Modifier.height(8.dp))
            }

            Button(
                onClick = {
                    val intent = Intent(
                        Intent.ACTION_VIEW,
                        Uri.parse("https://temperance-app.vercel.app/dashboard"),
                    )
                    context.startActivity(intent)
                },
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (linked && a11yConnected) Gold else MaterialTheme.colorScheme.surfaceVariant,
                    contentColor = if (linked && a11yConnected) Navy900 else Gold,
                ),
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.fillMaxWidth().height(44.dp),
            ) {
                Text("Open Web Dashboard ↗", fontWeight = FontWeight.SemiBold)
            }

            Spacer(Modifier.height(8.dp))

            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedButton(
                    enabled = !busy,
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, Navy600),
                    onClick = {
                        busy = true
                        statusMessage = "Syncing queued activity & privacy settings…"
                        scope.launch {
                            val count = TemperanceMonitorService.currentLogger?.flushToServer() ?: 0
                            statusMessage = "Synced $count queued event(s)."
                            busy = false
                        }
                    },
                    modifier = Modifier.weight(1f).height(42.dp),
                ) {
                    Text("Sync Now")
                }

                OutlinedButton(
                    enabled = !busy,
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, Navy600),
                    onClick = {
                        busy = true
                        statusMessage = "Running read-only device readiness scan…"
                        scope.launch {
                            val (inv, localReport) = withContext(Dispatchers.IO) {
                                AndroidAuditScanner.runLocalAudit(context)
                            }
                            if (linked) {
                                val (ok, _) = webSync.uploadOnboardingAudit(inv)
                                auditReport = localReport.copy(syncedToCloud = ok)
                                statusMessage = if (ok) {
                                    "Readiness audit complete and synced to your Web Dashboard."
                                } else {
                                    "Local readiness audit complete (cloud sync skipped)."
                                }
                            } else {
                                auditReport = localReport
                                statusMessage = "Local readiness audit complete — sign in anytime to also sync AI recommendations."
                            }
                            showAuditDialog = true
                            busy = false
                        }
                    },
                    modifier = Modifier.weight(1f).height(42.dp),
                ) {
                    Text("Readiness Audit")
                }
            }

            if (statusMessage.isNotBlank()) {
                Spacer(Modifier.height(10.dp))
                Text(
                    statusMessage,
                    style = MaterialTheme.typography.bodySmall,
                    color = Gold,
                )
            }
        }

        auditReport?.let { report ->
            ReadinessAuditReportCard(report = report, linked = linked)
        }

        // Prominent Voluntary Accountability Control Card
        Section(
            title = "Voluntary Accountability Control",
            description = "You can pause activity logging anytime. Your accountability partner is notified immediately via Push and/or Email.",
        ) {
            if (!isStopped) {
                Button(
                    enabled = !busy,
                    onClick = { showStopDialog = true },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = RedBtn,
                        contentColor = Color.White,
                    ),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth().height(46.dp),
                ) {
                    Text("End Logging (Alerts Partner)", fontWeight = FontWeight.Bold)
                }
            } else {
                Button(
                    enabled = !busy,
                    onClick = {
                        busy = true
                        scope.launch {
                            app.config.v2StoppedByUser = false
                            val sent = TemperanceMonitorService.currentLogger?.resumeLogging()
                                ?: webSync.reportLoggingState("resume", "")
                            onStoppedChanged(false)
                            statusMessage = if (sent) {
                                "Logging resumed (partner notified)."
                            } else {
                                "Logging resumed (offline — will notify partner on reconnect)."
                            }
                            busy = false
                        }
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFF0F766E),
                        contentColor = Color.White,
                    ),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth().height(46.dp),
                ) {
                    Text("Resume Logging", fontWeight = FontWeight.Bold)
                }
            }
        }
    }

    if (showStopDialog) {
        AlertDialog(
            onDismissRequest = { showStopDialog = false },
            title = { Text("End Activity Logging?", color = Red) },
            text = {
                Column {
                    Text(
                        "Your accountability partner will receive an IMMEDIATE alert via Push and/or Email, " +
                            "and this pause will appear in today's daily report.",
                    )
                    Spacer(Modifier.height(12.dp))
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
                            app.config.v2StoppedByUser = true
                            val sent = TemperanceMonitorService.currentLogger?.stopLoggingByUser(stopReason)
                                ?: webSync.reportLoggingState("stop_by_user", stopReason)
                            onStoppedChanged(true)
                            stopReason = ""
                            statusMessage = if (sent) {
                                "Logging paused. Immediate alert sent to partner."
                            } else {
                                "Logging paused (offline — will notify partner on reconnect)."
                            }
                            busy = false
                        }
                    },
                ) {
                    Text("End Logging", color = Red, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showStopDialog = false }) {
                    Text("Cancel")
                }
            },
        )
    }

    if (showAuditDialog) {
        auditReport?.let { report ->
            ReadinessAuditDialog(
                report = report,
                linked = linked,
                onDismiss = { showAuditDialog = false },
            )
        }
    }
}

@Composable
internal fun ReadinessAuditDialog(
    report: AndroidAuditScanner.LocalAuditReport,
    linked: Boolean,
    onDismiss: () -> Unit,
) {
    val badgeColor = when (report.overallReadiness) {
        "ready" -> Green
        "moderate" -> Amber
        else -> Red
    }
    val badgeLabel = when (report.overallReadiness) {
        "ready" -> "READY"
        "moderate" -> "REVIEW"
        else -> "ATTENTION"
    }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Device Readiness", style = MaterialTheme.typography.titleLarge)
                Text(badgeLabel, color = badgeColor, fontWeight = FontWeight.Bold, fontSize = 12.sp)
            }
        },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    report.summary,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (report.findings.isEmpty()) {
                    Text(
                        "No circumvention risks or missing core permissions detected on this phone.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = Green,
                    )
                } else {
                    report.findings.forEach { finding ->
                        val (sevColor, sevBg) = when (finding.severity) {
                            "high" -> Red to RedBg
                            "medium" -> Amber to AmberBg
                            else -> Green to GreenBg
                        }
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(Navy900, RoundedCornerShape(10.dp))
                                .border(1.dp, Navy600, RoundedCornerShape(10.dp))
                                .padding(10.dp),
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Box(
                                    Modifier
                                        .background(sevBg, RoundedCornerShape(6.dp))
                                        .padding(horizontal = 6.dp, vertical = 2.dp),
                                ) {
                                    Text(
                                        finding.severity.uppercase(),
                                        color = sevColor,
                                        fontSize = 9.sp,
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                                Spacer(Modifier.width(8.dp))
                                Text(
                                    finding.title,
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.SemiBold,
                                    color = MaterialTheme.colorScheme.onSurface,
                                )
                            }
                            Spacer(Modifier.height(4.dp))
                            Text(
                                finding.recommendation,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
                Text(
                    when {
                        report.syncedToCloud -> "Synced to your Web Dashboard for full AI review."
                        linked -> "Local scan complete."
                        else -> "Offline pre-link scan — sign in anytime to also save AI recommendations to your Web Dashboard."
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = if (report.syncedToCloud) Green else MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        },
        confirmButton = {
            Button(
                colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy900),
                onClick = onDismiss,
            ) {
                Text("Done", fontWeight = FontWeight.Bold)
            }
        },
    )
}

@Composable
internal fun ReadinessAuditReportCard(
    report: AndroidAuditScanner.LocalAuditReport,
    linked: Boolean,
) {
    val badge = when (report.overallReadiness) {
        "ready" -> SectionBadge("READY", BadgeKind.Active)
        "moderate" -> SectionBadge("REVIEW", BadgeKind.Warn)
        else -> SectionBadge("ATTENTION", BadgeKind.Danger)
    }
    Section(
        title = "Device Readiness Audit",
        description = report.summary,
        badge = badge,
    ) {
        if (report.findings.isEmpty()) {
            Text(
                "No circumvention risks or missing core permissions detected on this phone.",
                style = MaterialTheme.typography.bodyMedium,
                color = Green,
            )
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                report.findings.forEach { finding ->
                    val (sevColor, sevBg) = when (finding.severity) {
                        "high" -> Red to RedBg
                        "medium" -> Amber to AmberBg
                        else -> Green to GreenBg
                    }
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(Navy900, RoundedCornerShape(10.dp))
                            .border(1.dp, Navy600, RoundedCornerShape(10.dp))
                            .padding(11.dp),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                Modifier
                                    .background(sevBg, RoundedCornerShape(6.dp))
                                    .padding(horizontal = 6.dp, vertical = 2.dp),
                            ) {
                                Text(
                                    finding.severity.uppercase(),
                                    color = sevColor,
                                    fontSize = 9.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                            Spacer(Modifier.width(8.dp))
                            Text(
                                finding.title,
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = MaterialTheme.colorScheme.onSurface,
                            )
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(
                            finding.recommendation,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
        Spacer(Modifier.height(8.dp))
        Text(
            when {
                report.syncedToCloud -> "Synced to your Web Dashboard for full AI review."
                linked -> "Local scan complete."
                else -> "Offline pre-link scan — sign in anytime to also save & run AI analysis on your Web Dashboard."
            },
            style = MaterialTheme.typography.labelSmall,
            color = if (report.syncedToCloud) Green else MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}
