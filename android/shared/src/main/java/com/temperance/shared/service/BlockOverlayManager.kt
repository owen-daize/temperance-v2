package com.temperance.shared.service

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.os.Build
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Full-screen "content blocked" overlay. Mirrors block_overlay.py on
 * desktop — a system-level window covering the flagged content until
 * the user taps "Return to home".
 *
 * Requires SYSTEM_ALERT_WINDOW permission; we check
 * Settings.canDrawOverlays(context) before attempting to show.
 *
 * Call [setGoHomeAction] once during app init to provide the
 * accessibility-service-backed home action.
 */
object BlockOverlayManager {

    private var currentView: View? = null

    /** Set by the host app to provide the "go home" action (typically via accessibility service). */
    var goHome: (() -> Unit)? = null

    @SuppressLint("SetTextI18n")
    fun show(context: Context, reason: String, packageName: String) {
        if (!canOverlay(context)) return
        if (currentView != null) return

        val wm = context.getSystemService(WindowManager::class.java) ?: return

        val container = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#ee1a1a2e"))
            gravity = Gravity.CENTER
            setPadding(64, 64, 64, 64)
        }

        val title = TextView(context).apply {
            text = "Content blocked"
            textSize = 28f
            setTextColor(Color.parseColor("#c9a84c"))
            gravity = Gravity.CENTER
        }

        val body = TextView(context).apply {
            text = "Flagged content detected.\n\n$reason\n\nApp: $packageName"
            textSize = 16f
            setTextColor(Color.parseColor("#e0e0e0"))
            gravity = Gravity.CENTER
            setPadding(0, 32, 0, 32)
        }

        val closeBtn = Button(context).apply {
            text = "Return to home"
            setOnClickListener {
                dismiss(context)
                goHome?.invoke()
            }
        }

        container.addView(title)
        container.addView(body)
        container.addView(closeBtn)

        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_SYSTEM_ALERT
        }

        val params = WindowManager.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT,
            type,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT,
        )

        try {
            wm.addView(container, params)
            currentView = container
        } catch (_: Exception) {
            goHome?.invoke()
        }
    }

    fun dismiss(context: Context) {
        val v = currentView ?: return
        val wm = context.getSystemService(WindowManager::class.java) ?: return
        try { wm.removeView(v) } catch (_: Exception) { }
        currentView = null
    }

    fun canOverlay(context: Context): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(context)
        } else true
}
