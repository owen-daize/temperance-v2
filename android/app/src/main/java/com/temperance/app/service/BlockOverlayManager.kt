package com.temperance.app.service

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.os.Build
import android.os.CountDownTimer
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import com.temperance.app.TemperanceApplication
import com.temperance.app.challenges.ChallengeActivity
import com.temperance.app.data.Verses

/**
 * Full-screen "content blocked" overlay. Mirrors block_overlay.py on
 * desktop — a system-level window covering the flagged content until
 * the block duration countdown expires and the user taps "Return to
 * home" (or completes challenges, if the challenge layer is enabled).
 *
 * Requires SYSTEM_ALERT_WINDOW permission; we check
 * Settings.canDrawOverlays(context) before attempting to show.
 */
object BlockOverlayManager {

    private var currentView: View? = null
    private var countdownTimer: CountDownTimer? = null

    @SuppressLint("SetTextI18n")
    fun show(context: Context, reason: String, packageName: String, category: String? = null) {
        if (!canOverlay(context)) {
            android.util.Log.w("BlockOverlay", "SYSTEM_ALERT_WINDOW not granted — falling back to home + notification")
            TemperanceAccessibilityService.current?.performHome()
            showBlockNotification(context, reason, packageName)
            return
        }
        if (currentView != null) {
            // Dismiss stale overlay and show fresh one
            dismiss(context)
        }

        val wm = context.getSystemService(WindowManager::class.java) ?: return

        val app = context.applicationContext as? TemperanceApplication
        val durationSec = app?.config?.blockDurationSec ?: 30
        val challengeLayerOn = app?.config?.challengeLayerEnabled == true
        val hasChallenges = app?.config?.getBoolean("chal_master", false) == true

        val verse = Verses.getForCategory(category)

        val container = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#ee1a1a2e"))
            gravity = Gravity.CENTER
            setPadding(64, 64, 64, 64)
        }

        // Temperance equilibrium emblem marker
        val cross = TextView(context).apply {
            text = "\u25C8"
            textSize = 44f
            setTextColor(Color.parseColor("#d8b85c"))
            gravity = Gravity.CENTER
        }

        val title = TextView(context).apply {
            text = "Content blocked"
            textSize = 28f
            setTextColor(Color.parseColor("#c9a84c"))
            gravity = Gravity.CENTER
            setPadding(0, 16, 0, 0)
        }

        val body = TextView(context).apply {
            text = "Temperance flagged this content.\n\n$reason"
            textSize = 16f
            setTextColor(Color.parseColor("#e0e0e0"))
            gravity = Gravity.CENTER
            setPadding(0, 32, 0, 32)
        }

        // Scripture verse
        val verseText = TextView(context).apply {
            text = "\u201C${verse.text}\u201D"
            textSize = 17f
            setTextColor(Color.parseColor("#F8F4EF"))
            gravity = Gravity.CENTER
            setTypeface(null, Typeface.ITALIC)
            setPadding(32, 24, 32, 8)
        }

        val verseRef = TextView(context).apply {
            text = "\u2014 ${verse.ref}"
            textSize = 14f
            setTextColor(Color.parseColor("#c9a84c"))
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, 32)
        }

        // Countdown text — visible during block duration
        val countdownText = TextView(context).apply {
            textSize = 22f
            setTextColor(Color.parseColor("#c9a84c"))
            gravity = Gravity.CENTER
            setPadding(0, 16, 0, 16)
        }

        // Dismiss button — hidden until countdown completes
        val closeBtn = Button(context).apply {
            text = if (challengeLayerOn && hasChallenges) "Complete challenges to dismiss"
                   else "Return to home"
            visibility = View.GONE
            setOnClickListener {
                if (challengeLayerOn && hasChallenges) {
                    ChallengeActivity.startForOverlayDismiss(context)
                } else {
                    dismiss(context)
                    TemperanceAccessibilityService.current?.performHome()
                }
            }
        }

        // Use ScrollView in case verse text is long
        val scrollContent = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
        }
        scrollContent.addView(cross)
        scrollContent.addView(title)
        scrollContent.addView(body)
        scrollContent.addView(verseText)
        scrollContent.addView(verseRef)
        scrollContent.addView(countdownText)
        scrollContent.addView(closeBtn)

        val scrollView = ScrollView(context).apply {
            isFillViewport = true
            addView(scrollContent)
        }

        container.addView(scrollView, LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT,
        ))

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
            TemperanceAccessibilityService.current?.performHome()
            return
        }

        // Start countdown — button appears only after it finishes
        countdownTimer?.cancel()
        countdownTimer = object : CountDownTimer(durationSec * 1000L, 1000L) {
            override fun onTick(millisUntilFinished: Long) {
                val sec = (millisUntilFinished / 1000).toInt()
                val mm = sec / 60
                val ss = sec % 60
                countdownText.text = if (mm > 0) String.format("Locked for %d:%02d", mm, ss)
                                     else "Locked for ${ss}s"
            }
            override fun onFinish() {
                countdownText.text = ""
                closeBtn.visibility = View.VISIBLE
            }
        }.start()
    }

    fun dismiss(context: Context) {
        countdownTimer?.cancel()
        countdownTimer = null
        val v = currentView ?: return
        val wm = context.getSystemService(WindowManager::class.java) ?: return
        try { wm.removeView(v) } catch (_: Exception) { }
        currentView = null
    }

    fun canOverlay(context: Context): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(context)
        } else true

    private fun showBlockNotification(context: Context, reason: String, packageName: String) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? android.app.NotificationManager ?: return
        val verse = Verses.getForCategory(null)
        val notification = android.app.Notification.Builder(
            context,
            TemperanceApplication.CHANNEL_MONITOR,
        )
            .setContentTitle("Content blocked")
            .setContentText("$reason — ${verse.text}")
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setStyle(android.app.Notification.BigTextStyle()
                .bigText("$reason\n\n\u201C${verse.text}\u201D \u2014 ${verse.ref}\n\nGrant overlay permission in Settings for the full block screen."))
            .setAutoCancel(true)
            .build()
        nm.notify(BLOCK_NOTIFICATION_ID, notification)
    }

    private const val BLOCK_NOTIFICATION_ID = 1099
}
