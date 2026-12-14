package com.temperance.app.service

import android.content.Context
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.temperance.app.TemperanceApplication
import com.temperance.app.data.EventRow
import com.temperance.app.data.SpecialBlockEntry
import java.util.Calendar
import java.util.concurrent.TimeUnit

/**
 * Schedules and activates Special Block protocols via WorkManager.
 * Port of screentime_monitor.py on desktop.
 *
 * Protocols:
 *   bedtime          — bedtime window (e.g. 22:00-06:00), strict mode enforced
 *   full_block       — blocks everything except the launcher/phone
 *   productivity     — blocks a configurable set of distracting apps
 *   internet_block   — disables non-essential network (future: VPN-based)
 *   fall_prevention  — alerts partner when the user opens the app after hours
 *
 * Scheduling modes:
 *   manual   — user taps "Start now" with a duration
 *   once     — one-time at a specific date+time
 *   daily    — repeating daily window (e.g. 22:00-06:00)
 *   weekly   — repeating on specific days of the week
 *
 * Max durations: one-time = 24h, repeating = 12h (matches desktop).
 */
object SpecialBlockScheduler {

    private const val TAG = "SpecialBlockSched"
    private const val MAX_ONETIME_HOURS = 24
    private const val MAX_REPEATING_HOURS = 12

    /** Schedule (or reschedule) a protocol based on its DB entry. */
    fun schedule(context: Context, entry: SpecialBlockEntry) {
        val wm = WorkManager.getInstance(context)
        val tag = "special_block_${entry.protocol}"

        if (!entry.enabled) {
            wm.cancelAllWorkByTag(tag)
            Log.i(TAG, "Cancelled schedule for ${entry.protocol}")
            return
        }

        when (entry.frequency) {
            "manual" -> {
                // Manual = user taps "Start now" → we activate immediately for durationMinutes.
                val dur = entry.durationMinutes.toLong().coerceIn(1, MAX_ONETIME_HOURS * 60L)
                val work = OneTimeWorkRequestBuilder<ActivateWorker>()
                    .setInputData(workDataOf(
                        KEY_PROTOCOL to entry.protocol,
                        KEY_DURATION_MIN to dur,
                    ))
                    .addTag(tag)
                    .build()
                wm.enqueueUniqueWork(tag, ExistingWorkPolicy.REPLACE, work)
                Log.i(TAG, "Manual start ${entry.protocol} for ${dur}m")
            }

            "once" -> {
                // One-time at a future date. startTime is ISO string.
                val startMs = parseIsoToMs(entry.startTime) ?: return
                val delay = (startMs - System.currentTimeMillis()).coerceAtLeast(0)
                val dur = entry.durationMinutes.toLong().coerceIn(1, MAX_ONETIME_HOURS * 60L)
                val work = OneTimeWorkRequestBuilder<ActivateWorker>()
                    .setInitialDelay(delay, TimeUnit.MILLISECONDS)
                    .setInputData(workDataOf(
                        KEY_PROTOCOL to entry.protocol,
                        KEY_DURATION_MIN to dur,
                    ))
                    .addTag(tag)
                    .build()
                wm.enqueueUniqueWork(tag, ExistingWorkPolicy.REPLACE, work)
                Log.i(TAG, "Scheduled one-time ${entry.protocol} in ${delay / 1000}s for ${dur}m")
            }

            "daily", "weekly" -> {
                // Repeating: compute initial delay to next occurrence, then repeat every 24h (daily)
                // or 7 days (weekly, but we schedule daily and filter in the worker).
                val (startH, startM) = parseHHMM(entry.startTime) ?: return
                val delayMs = msUntilNextOccurrence(startH, startM, entry.daysOfWeek)
                val dur = entry.durationMinutes.toLong().coerceIn(1, MAX_REPEATING_HOURS * 60L)
                val repeat = if (entry.frequency == "weekly") 24L else 24L  // check daily, filter in worker
                val work = PeriodicWorkRequestBuilder<ActivateWorker>(repeat, TimeUnit.HOURS)
                    .setInitialDelay(delayMs, TimeUnit.MILLISECONDS)
                    .setInputData(workDataOf(
                        KEY_PROTOCOL to entry.protocol,
                        KEY_DURATION_MIN to dur,
                        KEY_DAYS to (entry.daysOfWeek ?: ""),
                        KEY_FREQUENCY to entry.frequency,
                    ))
                    .addTag(tag)
                    .build()
                wm.enqueueUniquePeriodicWork(tag, ExistingPeriodicWorkPolicy.UPDATE, work)
                Log.i(TAG, "Scheduled ${entry.frequency} ${entry.protocol} at $startH:$startM for ${dur}m")
            }
        }
    }

    /** Deactivate a running protocol immediately. */
    fun deactivate(context: Context, protocol: String) {
        WorkManager.getInstance(context).cancelAllWorkByTag("special_block_$protocol")
        Log.i(TAG, "Deactivated $protocol")
    }

    // ── Parsing helpers ───────────────────────────────────────────────────

    private fun parseHHMM(s: String?): Pair<Int, Int>? {
        if (s == null) return null
        val parts = s.split(":")
        if (parts.size < 2) return null
        return (parts[0].toIntOrNull() ?: return null) to (parts[1].toIntOrNull() ?: return null)
    }

    private fun parseIsoToMs(s: String?): Long? {
        if (s == null) return null
        return try {
            java.time.Instant.parse(s).toEpochMilli()
        } catch (_: Exception) {
            try { java.time.LocalDateTime.parse(s).atZone(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli() }
            catch (_: Exception) { null }
        }
    }

    private fun msUntilNextOccurrence(hour: Int, minute: Int, days: String?): Long {
        val now = Calendar.getInstance()
        val target = (now.clone() as Calendar).apply {
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        if (target.before(now)) target.add(Calendar.DAY_OF_YEAR, 1)

        // For weekly, advance to the next matching day
        if (!days.isNullOrBlank()) {
            val daySet = parseDays(days)
            if (daySet.isNotEmpty()) {
                for (i in 0..7) {
                    val dow = target.get(Calendar.DAY_OF_WEEK)
                    if (dow in daySet) break
                    target.add(Calendar.DAY_OF_YEAR, 1)
                }
            }
        }
        return (target.timeInMillis - now.timeInMillis).coerceAtLeast(0)
    }

    private fun parseDays(s: String): Set<Int> {
        val map = mapOf(
            "sun" to Calendar.SUNDAY, "mon" to Calendar.MONDAY,
            "tue" to Calendar.TUESDAY, "wed" to Calendar.WEDNESDAY,
            "thu" to Calendar.THURSDAY, "fri" to Calendar.FRIDAY,
            "sat" to Calendar.SATURDAY,
        )
        return s.lowercase().split(",").mapNotNull { map[it.trim()] }.toSet()
    }

    const val KEY_PROTOCOL = "protocol"
    const val KEY_DURATION_MIN = "duration_min"
    const val KEY_DAYS = "days"
    const val KEY_FREQUENCY = "frequency"
}

/**
 * Worker that activates a Special Block protocol when its scheduled time fires.
 * Activation means writing `active=true, activatedAt, expiresAt` to the DB,
 * logging an event, and (for bedtime/full_block) showing a notification.
 *
 * Deactivation is handled by a separate one-shot delayed worker enqueued at
 * activation time.
 */
class ActivateWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {

    override suspend fun doWork(): Result {
        val protocol = inputData.getString(SpecialBlockScheduler.KEY_PROTOCOL) ?: return Result.failure()
        val durMin = inputData.getLong(SpecialBlockScheduler.KEY_DURATION_MIN, 60)
        val freq = inputData.getString(SpecialBlockScheduler.KEY_FREQUENCY) ?: "manual"
        val days = inputData.getString(SpecialBlockScheduler.KEY_DAYS) ?: ""

        // Weekly filter: if this is a weekly schedule and today isn't in the day list, skip.
        if (freq == "weekly" && days.isNotBlank()) {
            val todayDow = Calendar.getInstance().getDisplayName(
                Calendar.DAY_OF_WEEK, Calendar.SHORT, java.util.Locale.ENGLISH
            )?.lowercase() ?: ""
            if (days.lowercase().split(",").none { it.trim() == todayDow }) {
                return Result.success() // Not today
            }
        }

        val app = applicationContext as? TemperanceApplication ?: return Result.failure()
        val db = app.database
        val now = System.currentTimeMillis()
        val expiresAt = now + durMin * 60_000

        // Mark active in DB
        val existing = db.specialBlockDao().get(protocol)
        db.specialBlockDao().upsert(
            (existing ?: SpecialBlockEntry(protocol = protocol)).copy(
                active = true,
                activatedAt = now,
                expiresAt = expiresAt,
            )
        )

        db.eventDao().insert(EventRow(
            timestamp = now,
            packageName = "com.temperance.app",
            source = "special_block",
            severity = "info",
            summary = "Special Block '$protocol' activated for ${durMin}m",
        ))

        Log.i("SpecialBlockActivate", "Activated $protocol until ${java.util.Date(expiresAt)}")

        // Schedule deactivation
        val deactivateWork = OneTimeWorkRequestBuilder<DeactivateWorker>()
            .setInitialDelay(durMin, TimeUnit.MINUTES)
            .setInputData(workDataOf(SpecialBlockScheduler.KEY_PROTOCOL to protocol))
            .addTag("special_block_deactivate_$protocol")
            .build()
        WorkManager.getInstance(applicationContext)
            .enqueueUniqueWork("deactivate_$protocol", ExistingWorkPolicy.REPLACE, deactivateWork)

        return Result.success()
    }
}

class DeactivateWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {

    override suspend fun doWork(): Result {
        val protocol = inputData.getString(SpecialBlockScheduler.KEY_PROTOCOL) ?: return Result.failure()
        val app = applicationContext as? TemperanceApplication ?: return Result.failure()
        val db = app.database

        val existing = db.specialBlockDao().get(protocol) ?: return Result.success()
        db.specialBlockDao().upsert(existing.copy(active = false, activatedAt = null, expiresAt = null))

        db.eventDao().insert(EventRow(
            timestamp = System.currentTimeMillis(),
            packageName = "com.temperance.app",
            source = "special_block",
            severity = "info",
            summary = "Special Block '$protocol' deactivated",
        ))

        Log.i("SpecialBlockDeactivate", "Deactivated $protocol")
        return Result.success()
    }
}
