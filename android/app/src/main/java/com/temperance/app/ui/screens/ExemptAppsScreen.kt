package com.temperance.app.ui.screens

import android.content.Intent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import com.temperance.app.ui.components.Section
import com.temperance.app.ui.theme.Amber
import com.temperance.app.ui.theme.AmberBg
import com.temperance.app.ui.theme.AmberBorder
import com.temperance.app.ui.theme.Gold
import com.temperance.app.ui.theme.Green
import com.temperance.app.ui.theme.Navy600
import com.temperance.app.ui.theme.Navy700
import com.temperance.app.ui.theme.Navy800
import com.temperance.app.ui.theme.Navy900
import com.temperance.app.ui.theme.Red
import com.temperance.app.ui.theme.RedBg
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private data class InstalledAppItem(
    val label: String,
    val packageName: String,
)

/**
 * Temperance v2 Exempt Apps Screen — searchable installed-app picker (full A–Z
 * LazyColumn) + live synced exemptions list. Every added/removed exemption
 * immediately notifies the accountability partner.
 */
@Composable
fun ExemptAppsScreen(app: TemperanceApplication) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val webSync = remember { WebSyncClient(app.config) }

    var exemptions by remember { mutableStateOf<List<WebSyncClient.RemoteAppExemption>>(emptyList()) }
    var installedApps by remember { mutableStateOf<List<InstalledAppItem>>(emptyList()) }
    var searchQuery by remember { mutableStateOf("") }
    var statusMsg by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(true) }
    var pendingPick by remember { mutableStateOf<InstalledAppItem?>(null) }
    var reasonDraft by remember { mutableStateOf("") }

    fun reloadExemptions() {
        scope.launch {
            loading = true
            val (ok, list) = webSync.fetchExemptApps()
            if (ok) exemptions = list
            loading = false
        }
    }

    LaunchedEffect(Unit) {
        reloadExemptions()
        installedApps = withContext(Dispatchers.IO) {
            val pm = context.packageManager
            val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            pm.queryIntentActivities(intent, 0)
                .mapNotNull { ri ->
                    val pkg = ri.activityInfo?.packageName ?: return@mapNotNull null
                    if (pkg == context.packageName) return@mapNotNull null
                    val label = ri.loadLabel(pm)?.toString()?.trim()?.ifBlank { pkg } ?: pkg
                    InstalledAppItem(label = label, packageName = pkg)
                }
                .distinctBy { it.packageName }
                .sortedBy { it.label.lowercase() }
        }
    }

    val exemptIdents = remember(exemptions) {
        exemptions.map { it.appIdentifier.lowercase() }.toSet()
    }

    val filteredApps = remember(installedApps, searchQuery, exemptIdents) {
        val q = searchQuery.trim().lowercase()
        installedApps
            .filter { it.packageName.lowercase() !in exemptIdents }
            .filter { q.isBlank() || it.label.lowercase().contains(q) || it.packageName.lowercase().contains(q) }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(top = 12.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        // Partner transparency notice banner
        item(key = "banner") {
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp),
                colors = CardDefaults.cardColors(containerColor = AmberBg),
                shape = RoundedCornerShape(13.dp),
                border = BorderStroke(1.dp, AmberBorder),
            ) {
                Column(Modifier.padding(14.dp)) {
                    Text(
                        "Partner Notification Active",
                        color = Amber,
                        fontWeight = FontWeight.Bold,
                        style = MaterialTheme.typography.titleMedium,
                    )
                    Spacer(Modifier.height(3.dp))
                    Text(
                        "Exempted apps skip accessibility text & on-device OCR. Adding or removing any exemption immediately alerts your accountability partner.",
                        color = Color(0xFFE4D0A1),
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
            }
        }

        if (statusMsg.isNotBlank()) {
            item(key = "status") {
                Text(
                    statusMsg,
                    color = if (statusMsg.startsWith("Error")) Red else Green,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.padding(horizontal = 18.dp, vertical = 2.dp),
                )
            }
        }

        // Active Exemptions Card
        item(key = "active_exemptions") {
            Section(
                title = "Active Exemptions (${exemptions.size})",
                description = "Synced across your account and visible to your partner.",
            ) {
                if (loading) {
                    Text("Loading exemptions…", color = MaterialTheme.colorScheme.onSurfaceVariant)
                } else if (exemptions.isEmpty()) {
                    Text(
                        "No apps exempted yet. All apps are included in your daily review.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodyMedium,
                    )
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        exemptions.forEach { ex ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(Navy900, RoundedCornerShape(10.dp))
                                    .border(
                                        1.dp,
                                        if (ex.highRisk) Red.copy(alpha = 0.5f) else Navy600,
                                        RoundedCornerShape(10.dp),
                                    )
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text(
                                            ex.displayName,
                                            fontWeight = FontWeight.SemiBold,
                                            color = MaterialTheme.colorScheme.onSurface,
                                        )
                                        Spacer(Modifier.width(6.dp))
                                        Box(
                                            Modifier
                                                .background(Navy700, RoundedCornerShape(6.dp))
                                                .padding(horizontal = 6.dp, vertical = 1.dp),
                                        ) {
                                            Text(
                                                ex.platform.uppercase(),
                                                fontSize = 9.sp,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            )
                                        }
                                        if (ex.highRisk) {
                                            Spacer(Modifier.width(6.dp))
                                            Box(
                                                Modifier
                                                    .background(RedBg, RoundedCornerShape(6.dp))
                                                    .padding(horizontal = 6.dp, vertical = 1.dp),
                                            ) {
                                                Text("RISK", fontSize = 9.sp, fontWeight = FontWeight.Bold, color = Red)
                                            }
                                        }
                                    }
                                    if (ex.reason.isNotBlank()) {
                                        Text(
                                            ex.reason,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                                TextButton(
                                    onClick = {
                                        scope.launch {
                                            val (ok, msg) = webSync.removeAppExemption(ex.id)
                                            statusMsg = if (ok) "Removed ${ex.displayName} — partner notified." else "Error: $msg"
                                            if (ok) reloadExemptions()
                                        }
                                    },
                                ) {
                                    Text("Remove", color = Red)
                                }
                            }
                        }
                    }
                }
            }
        }

        // Installed App Picker Header & Search Bar
        item(key = "picker_header") {
            Section(
                title = "Exempt an Installed App (${filteredApps.size})",
                description = "Tap any app below to exempt it (useful for password managers, banking, or work tools).",
            ) {
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = { searchQuery = it },
                    label = { Text("Search installed apps…") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(8.dp))
                OutlinedButton(
                    onClick = { reloadExemptions() },
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, Navy600),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Refresh Synced Exemptions")
                }
            }
        }

        // Full A-Z scrollable list of installed apps (lazily composed for smooth scrolling)
        items(filteredApps, key = { it.packageName }) { appItem ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp)
                    .background(Navy800, RoundedCornerShape(11.dp))
                    .border(1.dp, Navy600.copy(alpha = 0.8f), RoundedCornerShape(11.dp))
                    .clickable {
                        pendingPick = appItem
                        reasonDraft = ""
                    }
                    .padding(horizontal = 14.dp, vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        appItem.label,
                        fontWeight = FontWeight.Medium,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    Text(
                        appItem.packageName,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Text("+ Exempt", color = Gold, fontWeight = FontWeight.Bold, fontSize = 12.sp)
            }
        }
    }

    pendingPick?.let { chosen ->
        AlertDialog(
            onDismissRequest = { pendingPick = null },
            title = { Text("Exempt ${chosen.label}?") },
            text = {
                Column {
                    Text(
                        "Temperance will skip text & OCR capture inside ${chosen.label}. " +
                            "Your accountability partner will be notified immediately.",
                    )
                    Spacer(Modifier.height(10.dp))
                    OutlinedTextField(
                        value = reasonDraft,
                        onValueChange = { reasonDraft = it },
                        label = { Text("Reason for partner (optional)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                Button(
                    colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy900),
                    onClick = {
                        val target = chosen
                        val r = reasonDraft
                        pendingPick = null
                        scope.launch {
                            val (ok, msg) = webSync.addAppExemption(target.packageName, target.label, r)
                            statusMsg = if (ok) "Exempted ${target.label} — partner notified." else "Error: $msg"
                            if (ok) reloadExemptions()
                        }
                    },
                ) {
                    Text("Exempt & Notify Partner", fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { pendingPick = null }) {
                    Text("Cancel")
                }
            },
        )
    }
}
