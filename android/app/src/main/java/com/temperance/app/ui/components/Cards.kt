package com.temperance.app.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.temperance.app.ui.theme.Amber
import com.temperance.app.ui.theme.AmberBg
import com.temperance.app.ui.theme.Gold
import com.temperance.app.ui.theme.GoldBright
import com.temperance.app.ui.theme.GoldDim
import com.temperance.app.ui.theme.GoldMuted
import com.temperance.app.ui.theme.Gray
import com.temperance.app.ui.theme.Green
import com.temperance.app.ui.theme.GreenBg
import com.temperance.app.ui.theme.Navy600
import com.temperance.app.ui.theme.Navy800
import com.temperance.app.ui.theme.Navy850
import com.temperance.app.ui.theme.Navy900
import com.temperance.app.ui.theme.Red
import com.temperance.app.ui.theme.RedBg
import com.temperance.app.ui.theme.TextDim

/**
 * Minimalist geometric "T" brand mark matching the web & desktop Temperance logo.
 */
@Composable
fun TemperanceLogoMark(size: Dp = 36.dp) {
    Canvas(modifier = Modifier.size(size)) {
        val w = this.size.width
        val s = w / 64f
        drawRoundRect(
            brush = Brush.verticalGradient(listOf(Color(0xFF18223D), Navy900)),
            topLeft = Offset(2f * s, 2f * s),
            size = Size(60f * s, 60f * s),
            cornerRadius = CornerRadius(15f * s, 15f * s),
        )
        drawRoundRect(
            color = Gold.copy(alpha = 0.28f),
            topLeft = Offset(2.75f * s, 2.75f * s),
            size = Size(58.5f * s, 58.5f * s),
            cornerRadius = CornerRadius(14.25f * s, 14.25f * s),
            style = androidx.compose.ui.graphics.drawscope.Stroke(width = 1.5f * s),
        )
        val goldBrush = Brush.linearGradient(listOf(GoldBright, Gold, GoldMuted))
        drawRoundRect(
            brush = goldBrush,
            topLeft = Offset(15f * s, 17f * s),
            size = Size(34f * s, 7.5f * s),
            cornerRadius = CornerRadius(3.75f * s, 3.75f * s),
        )
        drawRoundRect(
            brush = goldBrush,
            topLeft = Offset(28.25f * s, 29f * s),
            size = Size(7.5f * s, 20f * s),
            cornerRadius = CornerRadius(3.75f * s, 3.75f * s),
        )
    }
}

/**
 * Sleek top brand bar shared across all v2 screens.
 */
@Composable
fun TemperanceBrandBar(isStopped: Boolean) {
    Column(
        Modifier
            .fillMaxWidth()
            .background(Navy850)
            .statusBarsPadding(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                TemperanceLogoMark(36.dp)
                Spacer(Modifier.width(10.dp))
                Column {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            "Temperance",
                            style = MaterialTheme.typography.titleLarge,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                        Spacer(Modifier.width(6.dp))
                        Box(
                            Modifier
                                .background(GoldDim, RoundedCornerShape(999.dp))
                                .border(1.dp, Gold.copy(alpha = 0.35f), RoundedCornerShape(999.dp))
                                .padding(horizontal = 7.dp, vertical = 1.dp),
                        ) {
                            Text("v2.0", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = Gold)
                        }
                    }
                    Text(
                        "Daily AI Accountability",
                        style = MaterialTheme.typography.labelSmall,
                        color = Gray,
                    )
                }
            }

            // Live status pill
            val pillBg = if (isStopped) RedBg else GreenBg
            val pillFg = if (isStopped) Red else Green
            val pillBorder = if (isStopped) Red.copy(alpha = 0.4f) else Green.copy(alpha = 0.38f)
            Row(
                modifier = Modifier
                    .background(pillBg, RoundedCornerShape(999.dp))
                    .border(1.dp, pillBorder, RoundedCornerShape(999.dp))
                    .padding(horizontal = 11.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(Modifier.size(7.dp).background(pillFg, CircleShape))
                Spacer(Modifier.width(6.dp))
                Text(
                    if (isStopped) "Paused" else "Active",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    color = pillFg,
                )
            }
        }
        HorizontalDivider(color = Navy600, thickness = 1.dp)
    }
}

/**
 * Compact rounded KPI metric tile matching the desktop UI.
 */
@Composable
fun KpiTile(
    label: String,
    value: String,
    valueColor: Color = MaterialTheme.colorScheme.onSurface,
    modifier: Modifier = Modifier,
) {
    Card(
        modifier = modifier,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        shape = RoundedCornerShape(13.dp),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
    ) {
        Column(Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
            Text(
                label.uppercase(),
                fontSize = 10.sp,
                fontWeight = FontWeight.Bold,
                color = TextDim,
            )
            Spacer(Modifier.height(3.dp))
            Text(
                value,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                color = valueColor,
                maxLines = 1,
            )
        }
    }
}

/**
 * Shared rounded card scaffold with crisp hairline border matching web & desktop.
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
        modifier = modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 6.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
    ) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    title,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.onSurface,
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

enum class BadgeKind { Active, Off, Locked, Warn, Info, Danger }

data class SectionBadge(val label: String, val kind: BadgeKind)

@Composable
private fun Badge(b: SectionBadge) {
    val (fg, bg) = when (b.kind) {
        BadgeKind.Active -> Green to GreenBg
        BadgeKind.Off    -> Gray to Navy800
        BadgeKind.Locked -> Gold to GoldDim
        BadgeKind.Warn   -> Amber to AmberBg
        BadgeKind.Danger -> Red to RedBg
        BadgeKind.Info   -> MaterialTheme.colorScheme.onSurface to MaterialTheme.colorScheme.surfaceVariant
    }
    Box(
        Modifier
            .background(bg, RoundedCornerShape(999.dp))
            .border(1.dp, fg.copy(alpha = 0.35f), RoundedCornerShape(999.dp))
            .padding(horizontal = 10.dp, vertical = 3.dp),
    ) {
        Text(
            b.label.uppercase(),
            color = fg,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.Bold,
        )
    }
}

@Composable
fun FieldRow(label: String, value: String, valueColor: Color? = null) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            label,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.width(12.dp))
        Text(
            value,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.Medium,
            color = valueColor ?: MaterialTheme.colorScheme.onSurface,
        )
    }
}
