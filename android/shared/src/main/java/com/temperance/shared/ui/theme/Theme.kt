package com.temperance.shared.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat

private val DarkColors = darkColorScheme(
    primary = Gold,
    onPrimary = Navy900,
    primaryContainer = GoldMuted,
    onPrimaryContainer = Navy900,
    secondary = GoldBright,
    onSecondary = Navy900,
    background = Navy900,
    onBackground = Color.White,
    surface = Navy800,
    onSurface = Color.White,
    surfaceVariant = Navy700,
    onSurfaceVariant = Color(0xFFD0D0DC),
    outline = Navy600,
    error = Red,
    onError = Color.White,
)

private val LightColors = lightColorScheme(
    primary = GoldDark,
    onPrimary = Color.White,
    primaryContainer = Gold,
    onPrimaryContainer = Navy900,
    secondary = GoldMuted,
    onSecondary = Color.White,
    background = Light100,
    onBackground = Color(0xFF1C1B1F),
    surface = Light200,
    onSurface = Color(0xFF1C1B1F),
    surfaceVariant = Light300,
    onSurfaceVariant = Color(0xFF5A5A6A),
    outline = Light400,
    error = Red,
    onError = Color.White,
)

@Composable
fun TemperanceTheme(
    themeMode: String = "system",  // "system", "dark", "light"
    content: @Composable () -> Unit,
) {
    val useDark = when (themeMode) {
        "dark" -> true
        "light" -> false
        else -> isSystemInDarkTheme()
    }
    val colors = if (useDark) DarkColors else LightColors

    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as? android.app.Activity)?.window
            window?.let {
                val statusColor = if (useDark) Navy900 else Light100
                it.statusBarColor = statusColor.toArgb()
                it.navigationBarColor = statusColor.toArgb()
                WindowCompat.getInsetsController(it, view).isAppearanceLightStatusBars = !useDark
            }
        }
    }
    MaterialTheme(
        colorScheme = colors,
        typography = Typography,
        content = content,
    )
}
