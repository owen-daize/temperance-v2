package com.temperance.shared.data

import androidx.room.Entity
import androidx.room.PrimaryKey

/**
 * Room entities. Schema tracks database.py on desktop — same column names
 * so web_sync payloads are interchangeable.
 */

@Entity(tableName = "config")
data class ConfigEntry(
    @PrimaryKey val key: String,
    val value: String,
)

/**
 * One row per content-analysis event. Mirrors desktop's `events` /
 * `smartwatch_log`. Used to show activity history and feed partner reports.
 */
@Entity(
    tableName = "events",
    indices = [
        androidx.room.Index("timestamp"),
        androidx.room.Index("severity", "timestamp"),
    ],
)
data class EventRow(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val timestamp: Long,
    val packageName: String,
    val source: String,                 // "accessibility", "package_install", "challenge", "system"
    val severity: String,               // "info", "warn", "block", "alert"
    val summary: String,
    val url: String? = null,
    val aiVerdict: String? = null,      // "safe" / "flagged" / "uncertain" / JSON
)

/**
 * The user's blocklists (domains, keywords, categories). On desktop these
 * are managed by blocklist_manager + DNR rules; on Android we apply them
 * in-code during AI analysis.
 */
@Entity(tableName = "blocklist")
data class BlocklistEntry(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val kind: String,    // "domain" | "keyword" | "category"
    val value: String,
    val source: String,  // "user" | "imported" | "partner"
    val enabled: Boolean = true,
)

/**
 * Scheduled Special Block protocols. Mirrors screentime_monitor.py:
 * bedtime, full_block, productivity, fall_prevention, internet_block.
 * Each row is one configured protocol; the schedule columns are serialized
 * JSON so we don't need a separate table per frequency.
 */
@Entity(tableName = "special_blocks")
data class SpecialBlockEntry(
    @PrimaryKey val protocol: String,    // "bedtime", "full_block", ...
    val enabled: Boolean = false,
    val frequency: String = "manual",    // "manual", "once", "daily", "weekly"
    val startTime: String? = null,       // HH:MM for daily/weekly, ISO for once
    val endTime: String? = null,
    val daysOfWeek: String? = null,      // "Mon,Tue,Wed,..." for weekly
    val durationMinutes: Int = 60,
    val active: Boolean = false,
    val activatedAt: Long? = null,
    val expiresAt: Long? = null,
)

/**
 * Per-app rules — equivalent to the Apps tab on desktop.
 * action: "whitelist" (ignore), "monitor" (analyze), "block" (hard block)
 */
@Entity(tableName = "app_rules")
data class AppRule(
    @PrimaryKey val packageName: String,
    val action: String,                 // "whitelist" | "monitor" | "block"
    val lastSeen: Long = 0,
)
