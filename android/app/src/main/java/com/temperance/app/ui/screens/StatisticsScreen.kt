package com.temperance.app.ui.screens

import androidx.compose.foundation.Canvas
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
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.temperance.app.TemperanceApplication
import com.temperance.app.data.EventRow
import com.temperance.app.ui.components.FieldRow
import com.temperance.app.ui.components.Section
import com.temperance.app.ui.theme.Amber
import com.temperance.app.ui.theme.Gold
import com.temperance.app.ui.theme.Green
import com.temperance.app.ui.theme.Red
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/**
 * Statistics screen — daily scores, category breakdown, top blocked,
 * hourly activity, and event history.
 */
@Composable
fun StatisticsScreen(app: TemperanceApplication) {
    var period by remember { mutableStateOf(7) } // 7, 14, or 30 days

    val recentEvents by app.database.eventDao().recent(5000)
        .collectAsStateWithLifecycle(initialValue = emptyList())

    val cutoff = System.currentTimeMillis() - period.toLong() * 24 * 60 * 60 * 1000
    val periodEvents = recentEvents.filter { it.timestamp >= cutoff }

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        // Period picker
        Section(title = "Statistics", description = "Activity overview for the selected period.") {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(7 to "7 days", 14 to "14 days", 30 to "30 days").forEach { (days, label) ->
                    FilterChip(
                        selected = period == days,
                        onClick = { period = days },
                        label = { Text(label) },
                    )
                }
            }
            Spacer(Modifier.height(4.dp))
            val blocks = periodEvents.count { it.severity == "block" }
            val warns = periodEvents.count { it.severity == "warn" }
            val total = periodEvents.size
            FieldRow("Total events", "$total")
            FieldRow("Blocks", "$blocks")
            FieldRow("Warnings", "$warns")
        }

        // Daily score chart
        DailyScoreSection(periodEvents, period)

        // Category breakdown
        CategoryBreakdownSection(periodEvents)

        // Top blocked
        TopBlockedSection(periodEvents)

        // Hourly activity
        HourlyActivitySection(periodEvents)

        // Recent events
        Section(title = "Recent events", description = null) {
            if (periodEvents.isEmpty()) {
                Text(
                    "No events in this period.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            } else {
                val fmt = SimpleDateFormat("MMM d HH:mm", Locale.getDefault())
                periodEvents.take(30).forEach { evt ->
                    FieldRow(
                        "${fmt.format(Date(evt.timestamp))} · ${evt.severity}",
                        evt.summary.take(50),
                        valueColor = when (evt.severity) {
                            "block" -> Red
                            "warn" -> Amber
                            else -> null
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun DailyScoreSection(events: List<EventRow>, period: Int) {
    val barColor = Green
    val warnColor = Amber
    val badColor = Red
    val labelColor = MaterialTheme.colorScheme.onSurfaceVariant

    // Calculate scores per day
    val dailyScores = remember(events, period) {
        val cal = Calendar.getInstance()
        val fmt = SimpleDateFormat("MM/dd", Locale.getDefault())
        val scores = mutableListOf<Pair<String, Int>>() // label, score
        for (i in period - 1 downTo 0) {
            cal.timeInMillis = System.currentTimeMillis()
            cal.add(Calendar.DAY_OF_YEAR, -i)
            val dayStart = cal.clone() as Calendar
            dayStart.set(Calendar.HOUR_OF_DAY, 0)
            dayStart.set(Calendar.MINUTE, 0)
            dayStart.set(Calendar.SECOND, 0)
            val dayEnd = dayStart.clone() as Calendar
            dayEnd.add(Calendar.DAY_OF_YEAR, 1)
            val dayBlocks = events.count {
                it.timestamp in dayStart.timeInMillis until dayEnd.timeInMillis && it.severity == "block"
            }
            val score = (85 - dayBlocks * 3).coerceIn(0, 100)
            scores.add(fmt.format(dayStart.time) to score)
        }
        scores
    }

    Section(
        title = "Daily score",
        description = "Score per day: 85 minus 3 per block, clamped 0-100.",
    ) {
        if (dailyScores.isEmpty()) {
            Text("No data.", style = MaterialTheme.typography.bodySmall)
        } else {
            Canvas(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(120.dp),
            ) {
                val barWidth = size.width / dailyScores.size.coerceAtLeast(1)
                dailyScores.forEachIndexed { i, (_, score) ->
                    val h = (score / 100f) * size.height * 0.85f
                    val color = when {
                        score >= 80 -> barColor
                        score >= 60 -> warnColor
                        else -> badColor
                    }
                    drawRect(
                        color = color,
                        topLeft = Offset(i * barWidth + 2, size.height - h),
                        size = Size(barWidth - 4, h),
                    )
                }
            }
            // Average score
            val avg = if (dailyScores.isNotEmpty())
                dailyScores.map { it.second }.average().toInt() else 0
            FieldRow("Average", "$avg / 100", valueColor = when {
                avg >= 80 -> Green
                avg >= 60 -> Amber
                else -> Red
            })
        }
    }
}

@Composable
private fun CategoryBreakdownSection(events: List<EventRow>) {
    val blocks = events.filter { it.severity == "block" }
    val bySource = blocks.groupBy { it.source }.mapValues { it.value.size }
        .entries.sortedByDescending { it.value }

    Section(title = "Block sources", description = "Where blocks originated.") {
        if (bySource.isEmpty()) {
            Text("No blocks.", style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
        } else {
            bySource.forEach { (source, count) ->
                FieldRow(source, "$count blocks")
            }
        }
    }
}

@Composable
private fun TopBlockedSection(events: List<EventRow>) {
    val blocks = events.filter { it.severity == "block" }
    val byApp = blocks.groupBy { it.packageName }.mapValues { it.value.size }
        .entries.sortedByDescending { it.value }.take(10)

    Section(title = "Top blocked apps", description = null) {
        if (byApp.isEmpty()) {
            Text("No blocks.", style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
        } else {
            byApp.forEach { (pkg, count) ->
                FieldRow(pkg, "$count")
            }
        }
    }
}

@Composable
private fun HourlyActivitySection(events: List<EventRow>) {
    val hourCounts = remember(events) {
        val counts = IntArray(24)
        events.forEach { evt ->
            val cal = Calendar.getInstance()
            cal.timeInMillis = evt.timestamp
            counts[cal.get(Calendar.HOUR_OF_DAY)]++
        }
        counts.toList()
    }
    val maxCount = hourCounts.max().coerceAtLeast(1)
    val barColor = Gold

    Section(title = "Hourly activity", description = "Events per hour of day.") {
        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(80.dp),
        ) {
            val barWidth = size.width / 24f
            hourCounts.forEachIndexed { h, count ->
                val height = (count.toFloat() / maxCount) * size.height * 0.9f
                drawRect(
                    color = barColor,
                    topLeft = Offset(h * barWidth + 1, size.height - height),
                    size = Size(barWidth - 2, height),
                )
            }
        }
    }
}
