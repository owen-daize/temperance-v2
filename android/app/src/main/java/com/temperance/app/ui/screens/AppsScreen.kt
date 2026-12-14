package com.temperance.app.ui.screens

import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.temperance.app.TemperanceApplication
import com.temperance.app.data.AppRule
import com.temperance.app.ui.components.Section
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private data class AppInfo(
    val packageName: String,
    val label: String,
    val isSystemApp: Boolean,
)

/**
 * Apps tab — shows ALL installed apps with per-app rules.
 * Each app gets a 3-way segmented button: Whitelist / Monitor / Block.
 * Default is Monitor. System apps are hidden by default.
 */
@Composable
fun AppsScreen(app: TemperanceApplication) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val rules by app.database.appRuleDao().all().collectAsStateWithLifecycle(initialValue = emptyList())
    val ruleMap = rules.associateBy { it.packageName }

    var allApps by remember { mutableStateOf<List<AppInfo>>(emptyList()) }
    var showSystemApps by remember { mutableStateOf(false) }
    var searchQuery by remember { mutableStateOf("") }
    var monitorInstalls by remember { mutableStateOf(app.config.monitorAppInstalls) }

    // Load installed apps on first composition
    LaunchedEffect(Unit) {
        withContext(Dispatchers.IO) {
            val pm = context.packageManager
            val installed = pm.getInstalledApplications(PackageManager.GET_META_DATA)
            allApps = installed.map { info ->
                AppInfo(
                    packageName = info.packageName,
                    label = info.loadLabel(pm).toString(),
                    isSystemApp = (info.flags and ApplicationInfo.FLAG_SYSTEM) != 0,
                )
            }.sortedWith(compareBy<AppInfo> { it.isSystemApp }.thenBy { it.label.lowercase() })
        }
    }

    val filteredApps = allApps.filter { appInfo ->
        (showSystemApps || !appInfo.isSystemApp) &&
            (searchQuery.isBlank() ||
                appInfo.label.contains(searchQuery, ignoreCase = true) ||
                appInfo.packageName.contains(searchQuery, ignoreCase = true))
    }

    Column(Modifier.fillMaxSize()) {
        // Search bar + system apps toggle
        Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
            OutlinedTextField(
                value = searchQuery,
                onValueChange = { searchQuery = it },
                label = { Text("Search apps") },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(8.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Show system apps", modifier = Modifier.weight(1f),
                    style = MaterialTheme.typography.bodyMedium)
                Switch(checked = showSystemApps, onCheckedChange = { showSystemApps = it })
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Monitor new installs", modifier = Modifier.weight(1f),
                    style = MaterialTheme.typography.bodyMedium)
                Switch(checked = monitorInstalls, onCheckedChange = {
                    monitorInstalls = it; app.config.monitorAppInstalls = it
                })
            }
            Text(
                "${filteredApps.size} apps" +
                    if (!showSystemApps) " (${allApps.count { it.isSystemApp }} system apps hidden)" else "",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        // App list
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            items(filteredApps, key = { it.packageName }) { appInfo ->
                val currentRule = ruleMap[appInfo.packageName]?.action ?: "monitor"
                AppRuleRow(
                    label = appInfo.label,
                    packageName = appInfo.packageName,
                    currentAction = currentRule,
                    onActionChange = { action ->
                        scope.launch(Dispatchers.IO) {
                            if (action == "monitor") {
                                // Remove rule to revert to default
                                app.database.appRuleDao().delete(appInfo.packageName)
                            } else {
                                app.database.appRuleDao().upsert(
                                    AppRule(
                                        packageName = appInfo.packageName,
                                        action = action,
                                        lastSeen = System.currentTimeMillis(),
                                    )
                                )
                            }
                        }
                    },
                )
            }
        }
    }
}

@Composable
private fun AppRuleRow(
    label: String,
    packageName: String,
    currentAction: String,
    onActionChange: (String) -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(label, style = MaterialTheme.typography.bodyMedium, maxLines = 1)
            Text(
                packageName,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            listOf("whitelist" to "W", "monitor" to "M", "block" to "B").forEach { (action, short) ->
                FilterChip(
                    selected = currentAction == action,
                    onClick = { onActionChange(action) },
                    label = { Text(short, style = MaterialTheme.typography.labelSmall) },
                )
            }
        }
    }
}
