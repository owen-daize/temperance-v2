package com.temperance.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.temperance.app.ui.theme.Amber
import com.temperance.app.ui.theme.Gold
import com.temperance.app.ui.theme.Gray
import com.temperance.app.ui.theme.Green
import com.temperance.app.ui.theme.Red

/**
 * Shared card scaffold used by every tab. Matches the boxed card layout
 * from gui.py (a title bar with optional status badge, followed by
 * description and content).
 */
@Composable
fun Section(
    title: String,
    description: String? = null,
    badge: SectionBadge? = null,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    Card(
        modifier = modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        shape = RoundedCornerShape(14.dp),
    ) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    title,
                    style = MaterialTheme.typography.titleLarge,
                    color = Gold,
                    modifier = Modifier.weight(1f),
                )
                badge?.let { Badge(it) }
            }
            if (description != null) {
                Spacer(Modifier.height(4.dp))
                Text(
                    description,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Spacer(Modifier.height(12.dp))
            content()
        }
    }
}

enum class BadgeKind { Active, Off, Locked, Warn, Info }

data class SectionBadge(val label: String, val kind: BadgeKind)

@Composable
private fun Badge(b: SectionBadge) {
    val (fg, bg) = when (b.kind) {
        BadgeKind.Active -> Color.Black to Green
        BadgeKind.Off    -> Color.Black to Gray
        BadgeKind.Locked -> Color.Black to Gold
        BadgeKind.Warn   -> Color.Black to Amber
        BadgeKind.Info   -> Color.White to MaterialTheme.colorScheme.surfaceVariant
    }
    androidx.compose.foundation.layout.Box(
        Modifier
            .background(bg, RoundedCornerShape(8.dp))
            .padding(horizontal = 10.dp, vertical = 4.dp),
    ) {
        Text(
            b.label.uppercase(),
            color = fg,
            style = MaterialTheme.typography.labelSmall,
        )
    }
}

@Composable
fun FieldRow(label: String, value: String, valueColor: Color? = null) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(label, style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f))
        Spacer(Modifier.width(8.dp))
        Text(value, style = MaterialTheme.typography.bodyMedium,
            color = valueColor ?: MaterialTheme.colorScheme.onSurface,
            maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
    }
}

@Composable
fun RedText(text: String) {
    Text(text, color = Red, style = MaterialTheme.typography.bodyMedium)
}
