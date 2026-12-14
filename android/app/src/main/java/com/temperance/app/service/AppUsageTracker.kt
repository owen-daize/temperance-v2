package com.temperance.app.service

import android.app.usage.UsageStatsManager
import android.content.Context
import com.temperance.app.data.AppRule
import com.temperance.app.data.TemperanceDatabase

/**
 * Thin wrapper over UsageStatsManager for the Apps tab + app-rule enforcement.
 *
 * The accessibility service already knows which package just emitted an
 * event, but we also want the ability to list the apps the user has
 * opened recently (to populate the Apps tab) and to look up a per-app
 * rule without hitting the DB on every accessibility tick.
 *
 * This file is pure utility — no long-running state, no coroutines.
 */
class AppUsageTracker(private val context: Context, private val db: TemperanceDatabase) {

    /**
     * Return packages foreground-active in the last `windowMs` milliseconds,
     * most-recently-used first. Relies on PACKAGE_USAGE_STATS being granted;
     * returns empty list if not.
     */
    fun recentForegroundPackages(windowMs: Long = 24L * 60 * 60 * 1000): List<String> {
        val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager
            ?: return emptyList()
        val now = System.currentTimeMillis()
        val stats = usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, now - windowMs, now)
            ?: return emptyList()
        return stats
            .filter { it.totalTimeInForeground > 0 }
            .sortedByDescending { it.lastTimeUsed }
            .map { it.packageName }
            .distinct()
    }

    /**
     * Look up the rule for a package, falling back to the "monitor" default.
     * Called from TemperanceMonitorService to decide whether to skip (whitelist),
     * analyze (monitor), or hard-block (block) an app's content.
     */
    suspend fun ruleFor(pkg: String): String =
        db.appRuleDao().get(pkg)?.action ?: "monitor"

    /** Upsert an app rule — called from AppsScreen when the user sets one. */
    suspend fun setRule(pkg: String, action: String) {
        require(action in ALLOWED_ACTIONS) { "invalid action: $action" }
        db.appRuleDao().upsert(
            AppRule(
                packageName = pkg,
                action = action,
                lastSeen = System.currentTimeMillis(),
            )
        )
    }

    companion object {
        val ALLOWED_ACTIONS = setOf("whitelist", "monitor", "block")
    }
}
