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
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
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
import com.temperance.app.data.SpecialBlockEntry
import com.temperance.app.service.SpecialBlockScheduler
import com.temperance.app.ui.components.BadgeKind
import com.temperance.app.ui.components.FieldRow
import com.temperance.app.ui.components.Section
import com.temperance.app.ui.components.SectionBadge
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

private val PROTOCOLS = listOf(
    Triple(
        "bedtime", "Bedtime",
        "Enforces strict mode during a nightly window. Most useful when scheduled daily."
    ),
    Triple(
        "full_block", "Full Block",
        "Blocks every app except the launcher and phone."
    ),
    Triple(
        "productivity", "Productivity",
        "Blocks distracting apps while allowing work and communication tools."
    ),
    Triple(
        "internet_block", "Internet Block",
        "Restricts non-essential network access."
    ),
    Triple(
        "fall_prevention", "Fall Prevention",
        "Alerts your partner when you use the device during blocked hours."
    ),
)

private val DURATION_OPTIONS = listOf(15, 30, 60, 120, 240, 480, 720, 1440)
private val DAYS_OF_WEEK = listOf("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")

/**
 * Schedule tab — weekly view + time-based scheduling for special block protocols.
 * Each protocol supports: Manual, One-time, Daily, Weekly scheduling modes.
 */
@Composable
fun ScheduleScreen(app: TemperanceApplication) {
    val blocks by app.database.specialBlockDao().all().collectAsStateWithLifecycle(initialValue = emptyList())
    val blockMap = blocks.associateBy { it.protocol }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        // Primary monitor status
        Section(
            title = "Primary monitor",
            description = "The content monitor runs 24/7 at all accountability levels. " +
                "No schedule needed.",
            badge = SectionBadge("24/7", BadgeKind.Active),
        ) {
            FieldRow("Level", app.config.accountabilityLevel.replaceFirstChar { it.titlecase() })
        }

        // Weekly overview
        WeeklyOverview(blockMap)

        // Protocol cards
        PROTOCOLS.forEach { (id, name, desc) ->
            val entry = blockMap[id]
            ProtocolCard(
                app = app,
                protocolId = id,
                name = name,
                description = desc,
                entry = entry,
                onSchedule = { newEntry ->
                    scope.launch(Dispatchers.IO) {
                        app.database.specialBlockDao().upsert(newEntry)
                        SpecialBlockScheduler.schedule(context, newEntry)
                    }
                },
                onStop = {
                    scope.launch(Dispatchers.IO) {
                        SpecialBlockScheduler.deactivate(context, id)
                        entry?.let {
                            app.database.specialBlockDao().upsert(
                                it.copy(active = false, activatedAt = null, expiresAt = null)
                            )
                        }
                    }
                },
            )
        }
    }
}

@Composable
private fun WeeklyOverview(blockMap: Map<String, SpecialBlockEntry>) {
    val activeProtocols = blockMap.values.filter { it.active }
    val scheduledProtocols = blockMap.values.filter { it.enabled && !it.active }

    Section(
        title = "This week",
        description = null,
        badge = if (activeProtocols.isNotEmpty()) SectionBadge(
            "${activeProtocols.size} ACTIVE", BadgeKind.Active
        ) else null,
    ) {
        if (activeProtocols.isEmpty() && scheduledProtocols.isEmpty()) {
            Text(
                "No active or scheduled protocols. Configure one below.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            activeProtocols.forEach { entry ->
                val name = PROTOCOLS.firstOrNull { it.first == entry.protocol }?.second
                    ?: entry.protocol
                val remaining = entry.expiresAt?.let {
                    ((it - System.currentTimeMillis()) / 60_000).coerceAtLeast(0)
                }
                FieldRow(name, "Active" + if (remaining != null) " (${remaining}m left)" else "")
            }
            scheduledProtocols.forEach { entry ->
                val name = PROTOCOLS.firstOrNull { it.first == entry.protocol }?.second
                    ?: entry.protocol
                val info = buildString {
                    append(entry.frequency.replaceFirstChar { it.titlecase() })
                    if (!entry.startTime.isNullOrBlank()) append(" at ${entry.startTime}")
                    if (!entry.daysOfWeek.isNullOrBlank()) append(" (${entry.daysOfWeek})")
                }
                FieldRow(name, info)
            }
        }
    }
}

@Composable
private fun ProtocolCard(
    app: TemperanceApplication,
    protocolId: String,
    name: String,
    description: String,
    entry: SpecialBlockEntry?,
    onSchedule: (SpecialBlockEntry) -> Unit,
    onStop: () -> Unit,
) {
    val isActive = entry?.active == true
    var frequency by remember(entry) { mutableStateOf(entry?.frequency ?: "manual") }
    var selectedDuration by remember(entry) { mutableStateOf(entry?.durationMinutes ?: 60) }
    var startTime by remember(entry) { mutableStateOf(entry?.startTime ?: "22:00") }
    var endTime by remember(entry) { mutableStateOf(entry?.endTime ?: "06:00") }
    var selectedDays by remember(entry) {
        mutableStateOf(entry?.daysOfWeek?.split(",")?.map { it.trim() }?.toSet() ?: emptySet())
    }

    Section(
        title = name,
        description = description,
        badge = when {
            isActive -> SectionBadge("ACTIVE", BadgeKind.Active)
            entry?.enabled == true -> SectionBadge("SCHEDULED", BadgeKind.Warn)
            else -> SectionBadge("OFF", BadgeKind.Off)
        },
    ) {
        if (isActive) {
            // Active state — show remaining time + stop button
            val expiresAt = entry?.expiresAt
            if (expiresAt != null) {
                val remaining = ((expiresAt - System.currentTimeMillis()) / 60_000).coerceAtLeast(0)
                FieldRow("Remaining", "${remaining}m")
            }
            FieldRow("Frequency", frequency.replaceFirstChar { it.titlecase() })
            Spacer(Modifier.height(4.dp))
            OutlinedButton(onClick = onStop) { Text("Stop now") }
        } else {
            // Configuration state
            // Frequency picker
            Text("Frequency:", style = MaterialTheme.typography.labelLarge)
            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                listOf("manual" to "Manual", "once" to "One-time",
                    "daily" to "Daily", "weekly" to "Weekly").forEach { (id, label) ->
                    FilterChip(
                        selected = frequency == id,
                        onClick = { frequency = id },
                        label = { Text(label, style = MaterialTheme.typography.labelSmall) },
                    )
                }
            }

            Spacer(Modifier.height(8.dp))

            when (frequency) {
                "manual" -> {
                    // Duration picker + Start Now
                    DurationPicker(selectedDuration) { selectedDuration = it }
                    Spacer(Modifier.height(8.dp))
                    Button(onClick = {
                        onSchedule(SpecialBlockEntry(
                            protocol = protocolId,
                            enabled = true,
                            frequency = "manual",
                            durationMinutes = selectedDuration,
                        ))
                    }) { Text("Start now") }
                }

                "once" -> {
                    // Start time + duration
                    OutlinedTextField(
                        value = startTime,
                        onValueChange = { startTime = it },
                        label = { Text("Start time (HH:MM or ISO datetime)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(4.dp))
                    DurationPicker(selectedDuration) { selectedDuration = it }
                    Spacer(Modifier.height(8.dp))
                    Button(onClick = {
                        onSchedule(SpecialBlockEntry(
                            protocol = protocolId,
                            enabled = true,
                            frequency = "once",
                            startTime = startTime,
                            durationMinutes = selectedDuration,
                        ))
                    }) { Text("Schedule") }
                }

                "daily" -> {
                    // Start time + end time (or duration)
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        OutlinedTextField(
                            value = startTime,
                            onValueChange = { startTime = it },
                            label = { Text("Start (HH:MM)") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = endTime,
                            onValueChange = { endTime = it },
                            label = { Text("End (HH:MM)") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    Spacer(Modifier.height(4.dp))
                    DurationPicker(selectedDuration) { selectedDuration = it }
                    Spacer(Modifier.height(8.dp))
                    Button(onClick = {
                        onSchedule(SpecialBlockEntry(
                            protocol = protocolId,
                            enabled = true,
                            frequency = "daily",
                            startTime = startTime,
                            endTime = endTime,
                            durationMinutes = selectedDuration,
                        ))
                    }) { Text("Schedule daily") }
                }

                "weekly" -> {
                    // Day-of-week checkboxes + start/end time
                    Text("Days:", style = MaterialTheme.typography.labelLarge)
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        DAYS_OF_WEEK.forEach { day ->
                            FilterChip(
                                selected = day in selectedDays,
                                onClick = {
                                    selectedDays = if (day in selectedDays)
                                        selectedDays - day else selectedDays + day
                                },
                                label = { Text(day.take(2), style = MaterialTheme.typography.labelSmall) },
                            )
                        }
                    }
                    Spacer(Modifier.height(4.dp))
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        OutlinedTextField(
                            value = startTime,
                            onValueChange = { startTime = it },
                            label = { Text("Start (HH:MM)") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = endTime,
                            onValueChange = { endTime = it },
                            label = { Text("End (HH:MM)") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    Spacer(Modifier.height(4.dp))
                    DurationPicker(selectedDuration) { selectedDuration = it }
                    Spacer(Modifier.height(8.dp))
                    Button(
                        onClick = {
                            onSchedule(SpecialBlockEntry(
                                protocol = protocolId,
                                enabled = true,
                                frequency = "weekly",
                                startTime = startTime,
                                endTime = endTime,
                                daysOfWeek = selectedDays.joinToString(","),
                                durationMinutes = selectedDuration,
                            ))
                        },
                        enabled = selectedDays.isNotEmpty(),
                    ) { Text("Schedule weekly") }
                }
            }
        }
    }
}

@Composable
private fun DurationPicker(selected: Int, onSelect: (Int) -> Unit) {
    Text("Duration:", style = MaterialTheme.typography.labelLarge)
    Spacer(Modifier.height(4.dp))
    Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        DURATION_OPTIONS.take(4).forEach { mins ->
            val label = if (mins < 60) "${mins}m" else "${mins / 60}h"
            FilterChip(
                selected = selected == mins,
                onClick = { onSelect(mins) },
                label = { Text(label, style = MaterialTheme.typography.labelSmall) },
            )
        }
    }
    Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        DURATION_OPTIONS.drop(4).forEach { mins ->
            val label = if (mins < 60) "${mins}m" else "${mins / 60}h"
            FilterChip(
                selected = selected == mins,
                onClick = { onSelect(mins) },
                label = { Text(label, style = MaterialTheme.typography.labelSmall) },
            )
        }
    }
}
