package com.temperance.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.temperance.app.TemperanceApplication
import com.temperance.app.ui.components.FieldRow
import com.temperance.app.ui.components.Section

/**
 * Screens kept from the original placeholder set. AppsScreen and
 * ScheduleScreen have been moved to their own files.
 */

@Composable
fun MonitorScreen(app: TemperanceApplication) = ScrollingColumn {
    val recent by app.database.eventDao().recent(50).collectAsStateWithLifecycle(initialValue = emptyList())

    Section(
        title = "Smart Monitor",
        description = "AI-powered analysis of every screen you view. Each entry below " +
            "is one classification the AI produced from the accessibility service's " +
            "visible-text snapshot.",
    ) {
        FieldRow("Provider", app.config.aiProvider)
        FieldRow("Model", app.config.aiModel)
        FieldRow("Severity", app.config.smartwatchSeverity.replaceFirstChar { it.titlecase() })
        FieldRow("Events logged", recent.size.toString())
    }

    Section(
        title = "Recent classifications",
        description = null,
    ) {
        if (recent.isEmpty()) {
            Text(
                "Nothing yet. Grant the accessibility service permission from " +
                    "Settings to start producing events.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            recent.take(25).forEach { evt ->
                val timeFmt = if (app.config.use24HourTime) "MMM d HH:mm" else "MMM d hh:mm a"
                val time = java.text.SimpleDateFormat(timeFmt,
                    java.util.Locale.getDefault())
                    .format(java.util.Date(evt.timestamp))
                FieldRow("$time · ${evt.packageName}",
                    "${evt.aiVerdict ?: evt.severity} — ${evt.summary.take(50)}")
            }
        }
    }
}

@Composable
fun NotificationsScreen(app: TemperanceApplication) = ScrollingColumn {
    Section(
        title = "Partner notifications",
        description = "Active when your accountability level is Moderate or Strict. " +
            "Your partner receives an email whenever content is flagged or a new app " +
            "is installed.",
    ) {
        FieldRow("Partner email", app.config.partnerEmail ?: "— not set —")
        FieldRow("Your email", app.config.userEmail ?: "— not set —")
        FieldRow("Partner mode", if (app.config.isPartnerMode()) "Active" else "Off")
    }

    Section(
        title = "What gets sent",
        description = null,
    ) {
        Text(
            "Only the event metadata: app package, timestamp, reason from the AI, and " +
                "if a URL was detected, the URL. We never send the full text content " +
                "to the webapp — the partner only ever sees the AI's summary.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun ScrollingColumn(content: @Composable () -> Unit) {
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        content()
    }
}
