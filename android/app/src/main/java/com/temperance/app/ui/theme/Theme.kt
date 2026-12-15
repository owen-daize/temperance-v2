package com.temperance.app.ui.theme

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
    primaryContainer = GoldDim,
    onPrimaryContainer = GoldBright,
    secondary = GoldBright,
    onSecondary = Navy900,
    background = Navy900,
    onBackground = Color(0xFFF3F4F6),
    surface = Navy800,
    onSurface = Color(0xFFF3F4F6),
    surfaceVariant = Navy700,
    onSurfaceVariant = Gray,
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
    onBackground = Color(0xFF1A1D29),
    surface = Light200,
    onSurface = Color(0xFF1A1D29),
    surfaceVariant = Light300,
    onSurfaceVariant = Color(0xFF5B6478),
    outline = Light400,
    error = RedBtn,
    onError = Color.White,
)

@Composable
fun TemperanceTheme(
    themeMode: String = "dark", // defaults to sleek midnight-navy matching desktop & web
    content: @Composable () -> Unit,
) {
    val useDark = when (themeMode) {
        "light" -> false
        "system" -> isSystemInDarkTheme()
        else -> true
    }
    val colors = if (useDark) DarkColors else LightColors

    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as? android.app.Activity)?.window
            window?.let {
                val barColor = if (useDark) Navy850 else Light100
                @Suppress("DEPRECATION")
                it.statusBarColor = barColor.toArgb()
                @Suppress("DEPRECATION")
                it.navigationBarColor = barColor.toArgb()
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
