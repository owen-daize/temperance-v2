package com.temperance.shared.ui.theme

import androidx.compose.ui.graphics.Color

/**
 * Palette ported from the desktop GUI (gui.py `PALETTE` dict). Keeping
 * identical values so Android and Linux/Windows look like the same app.
 */

// ---- Dark theme base ----
val Navy900 = Color(0xFF1A1A2E)      // window background
val Navy800 = Color(0xFF22223A)      // card background
val Navy700 = Color(0xFF2E2E46)      // elevated surface
val Navy600 = Color(0xFF3C3C58)      // hover / outline

// ---- Light theme base ----
val Light100 = Color(0xFFF5F3EE)     // window background (warm off-white)
val Light200 = Color(0xFFFFFFFF)     // card background
val Light300 = Color(0xFFEBE8E0)     // elevated surface
val Light400 = Color(0xFFD5D0C6)     // outline / border

// ---- Accent ----
val Gold = Color(0xFFC9A84C)         // primary accent (titles, selected nav)
val GoldMuted = Color(0xFFA98B3C)    // pressed gold
val GoldBright = Color(0xFFE8CB6A)   // highlight
val GoldDark = Color(0xFF8B7332)     // gold on light backgrounds

// ---- Status ----
val Green = Color(0xFF6FBF73)        // active / ok
val Red = Color(0xFFD25555)          // block / error
val Amber = Color(0xFFE8A34A)        // warn / uncertain
val Gray = Color(0xFF9090A4)         // inactive
