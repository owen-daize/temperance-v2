package com.temperance.shared.data

import android.content.Context
import androidx.core.content.edit

/**
 * Mirrors config.py on desktop. Lightweight key/value layer backed by
 * SharedPreferences — chosen over DataStore for the non-async getters
 * (the accessibility service hot-path can't suspend).
 *
 * Four accountability levels, identical to desktop:
 *   unsafe < locked < moderate < strict
 *
 * is_challenge_layer_enabled() / is_locked_mode() / is_protected() ports
 * are the three helpers referenced throughout the app.
 */
class ConfigRepository(context: Context) {

    private val prefs = context.getSharedPreferences("temperance", Context.MODE_PRIVATE)

    // ---- Accountability level ----

    var accountabilityLevel: String
        get() = prefs.getString(KEY_LEVEL, DEFAULT_LEVEL) ?: DEFAULT_LEVEL
        set(value) {
            if (value !in ALLOWED_LEVELS) return
            prefs.edit { putString(KEY_LEVEL, value) }
        }

    fun isLockedMode(): Boolean = accountabilityLevel == "locked"

    fun isProtected(): Boolean = accountabilityLevel != "unsafe"

    fun isPartnerMode(): Boolean = accountabilityLevel in setOf("moderate", "strict")

    /**
     * Are challenges active as a gate?
     *   locked  → always yes
     *   moderate/strict → yes if user opted in (challenge layer on top of partner)
     *   unsafe  → never
     */
    fun isChallengeLayerEnabled(): Boolean = when (accountabilityLevel) {
        "locked" -> true
        "moderate", "strict" -> prefs.getBoolean(KEY_CHALLENGES_ON_PARTNER, false)
        else -> false
    }

    fun setChallengeLayerForPartnerMode(enabled: Boolean) {
        prefs.edit { putBoolean(KEY_CHALLENGES_ON_PARTNER, enabled) }
    }

    // ---- Partner / sync ----

    var partnerEmail: String?
        get() = prefs.getString(KEY_PARTNER_EMAIL, null)
        set(v) = prefs.edit { putString(KEY_PARTNER_EMAIL, v) }.let { }

    var userEmail: String?
        get() = prefs.getString(KEY_USER_EMAIL, null)
        set(v) = prefs.edit { putString(KEY_USER_EMAIL, v) }.let { }

    var webSyncToken: String?
        get() = prefs.getString(KEY_SYNC_TOKEN, null)
        set(v) = prefs.edit { putString(KEY_SYNC_TOKEN, v) }.let { }

    // ---- AI provider ----

    var aiProvider: String
        get() = prefs.getString(KEY_AI_PROVIDER, "anthropic") ?: "anthropic"
        set(v) = prefs.edit { putString(KEY_AI_PROVIDER, v) }.let { }

    var aiApiKey: String?
        get() = prefs.getString(KEY_AI_KEY, null)
        set(v) = prefs.edit { putString(KEY_AI_KEY, v) }.let { }

    var aiModel: String
        get() = prefs.getString(KEY_AI_MODEL, "claude-haiku-4-5-20251001") ?: "claude-haiku-4-5-20251001"
        set(v) = prefs.edit { putString(KEY_AI_MODEL, v) }.let { }

    /** Custom OpenAI-compatible base URL (for Groq, Together, local LLMs). */
    var aiBaseUrl: String?
        get() = prefs.getString(KEY_AI_BASE_URL, null)
        set(v) = prefs.edit { putString(KEY_AI_BASE_URL, v) }.let { }

    // ---- Blocking config ----

    /**
     * Comma-separated enabled hard-block categories.
     * "adult" is always on — the UI enforces this but we also enforce at read time.
     */
    var enabledCategories: String
        get() {
            val stored = prefs.getString(KEY_ENABLED_CATEGORIES, "adult") ?: "adult"
            // Ensure adult is always present
            return if ("adult" !in stored.split(",")) "adult,$stored" else stored
        }
        set(v) {
            val cats = v.split(",").toMutableSet()
            cats.add("adult") // enforce adult always on
            prefs.edit { putString(KEY_ENABLED_CATEGORIES, cats.joinToString(",")) }
        }

    fun enabledCategorySet(): Set<String> = enabledCategories.split(",").filter { it.isNotBlank() }.toSet()

    /** Comma-separated blocked social media platform IDs. */
    var blockedSocialMedia: String
        get() = prefs.getString(KEY_BLOCKED_SOCIAL, "") ?: ""
        set(v) = prefs.edit { putString(KEY_BLOCKED_SOCIAL, v) }.let { }

    fun blockedSocialMediaSet(): Set<String> = blockedSocialMedia.split(",").filter { it.isNotBlank() }.toSet()

    /** SmartWatch severity: "low", "moderate", "strict". */
    var smartwatchSeverity: String
        get() = prefs.getString(KEY_SW_SEVERITY, "low") ?: "low"
        set(value) {
            if (value !in ALLOWED_SEVERITIES) return
            prefs.edit { putString(KEY_SW_SEVERITY, value) }
        }

    /**
     * Comma-separated enabled SmartWatch keyword lists.
     * "adult" is always on. In strict mode ALL lists are forced on.
     */
    var smartwatchKeywordLists: String
        get() {
            if (smartwatchSeverity == "strict") {
                return "adult,gambling,drugs,piracy,social_media,streaming,ai_tools,violence,other_media"
            }
            val stored = prefs.getString(KEY_SW_KEYWORDS, "adult") ?: "adult"
            return if ("adult" !in stored.split(",")) "adult,$stored" else stored
        }
        set(v) {
            val lists = v.split(",").toMutableSet()
            lists.add("adult")
            prefs.edit { putString(KEY_SW_KEYWORDS, lists.joinToString(",")) }
        }

    fun smartwatchKeywordListSet(): Set<String> = smartwatchKeywordLists.split(",").filter { it.isNotBlank() }.toSet()

    /** Block overlay duration in seconds. */
    var blockDurationSec: Int
        get() = prefs.getInt(KEY_BLOCK_DURATION, 30)
        set(v) = prefs.edit { putInt(KEY_BLOCK_DURATION, v) }.let { }

    /** Search monitoring level: "off", "email", "block". */
    var searchMonitorLevel: String
        get() = prefs.getString(KEY_SEARCH_MONITOR, "off") ?: "off"
        set(value) {
            if (value !in ALLOWED_SEARCH_LEVELS) return
            prefs.edit { putString(KEY_SEARCH_MONITOR, value) }
        }

    /** Whether fuzzy URL matching is enabled. */
    var fuzzyBlockingEnabled: Boolean
        get() = prefs.getBoolean(KEY_FUZZY_BLOCKING, true)
        set(v) = prefs.edit { putBoolean(KEY_FUZZY_BLOCKING, v) }.let { }

    // ---- Feature toggles ----

    var tutorialCompleted: Boolean
        get() = prefs.getBoolean(KEY_TUTORIAL_DONE, false)
        set(v) = prefs.edit { putBoolean(KEY_TUTORIAL_DONE, v) }.let { }

    var monitorAppInstalls: Boolean
        get() = prefs.getBoolean(KEY_MONITOR_INSTALLS, true)
        set(v) = prefs.edit { putBoolean(KEY_MONITOR_INSTALLS, v) }.let { }

    /** If true, PackageEventReceiver challenge-gates install-dialog taps */
    var gateAppInstalls: Boolean
        get() = prefs.getBoolean(KEY_GATE_INSTALLS, false)
        set(v) = prefs.edit { putBoolean(KEY_GATE_INSTALLS, v) }.let { }

    var deepVisionEnabled: Boolean
        get() = prefs.getBoolean(KEY_DEEP_VISION, false)
        set(v) = prefs.edit { putBoolean(KEY_DEEP_VISION, v) }.let { }

    // ---- Theme ----

    /** "system", "dark", or "light" */
    var themeMode: String
        get() = prefs.getString(KEY_THEME_MODE, "system") ?: "system"
        set(v) = prefs.edit { putString(KEY_THEME_MODE, v) }.let { }

    // ---- Generic key/value for less-hot settings (mirrors config.get_setting on desktop) ----

    fun getString(key: String, default: String? = null): String? =
        prefs.getString(key, default)

    fun putString(key: String, value: String?) {
        prefs.edit { putString(key, value) }
    }

    fun getBoolean(key: String, default: Boolean = false): Boolean =
        prefs.getBoolean(key, default)

    fun putBoolean(key: String, value: Boolean) {
        prefs.edit { putBoolean(key, value) }
    }

    fun commitBoolean(key: String, value: Boolean) {
        prefs.edit(commit = true) { putBoolean(key, value) }
    }

    fun getLong(key: String, default: Long = 0L): Long =
        prefs.getLong(key, default)

    fun putLong(key: String, value: Long) {
        prefs.edit { putLong(key, value) }
    }

    fun getInt(key: String, default: Int = 0): Int =
        prefs.getInt(key, default)

    fun putInt(key: String, value: Int) {
        prefs.edit { putInt(key, value) }
    }

    companion object {
        const val DEFAULT_LEVEL = "unsafe"
        val ALLOWED_LEVELS = setOf("unsafe", "locked", "moderate", "strict")
        val ALLOWED_SEVERITIES = setOf("low", "moderate", "strict")
        val ALLOWED_SEARCH_LEVELS = setOf("off", "email", "block")

        private const val KEY_LEVEL = "accountability_level"
        private const val KEY_CHALLENGES_ON_PARTNER = "challenges_on_partner"
        private const val KEY_PARTNER_EMAIL = "partner_email"
        private const val KEY_USER_EMAIL = "user_email"
        private const val KEY_SYNC_TOKEN = "web_sync_token"
        private const val KEY_AI_PROVIDER = "ai_provider"
        private const val KEY_AI_KEY = "ai_api_key"
        private const val KEY_AI_MODEL = "ai_model"
        private const val KEY_TUTORIAL_DONE = "tutorial_completed"
        private const val KEY_MONITOR_INSTALLS = "monitor_app_installs"
        private const val KEY_GATE_INSTALLS = "gate_app_installs"
        private const val KEY_DEEP_VISION = "deep_vision"
        private const val KEY_THEME_MODE = "theme_mode"
        private const val KEY_AI_BASE_URL = "ai_base_url"
        private const val KEY_ENABLED_CATEGORIES = "enabled_categories"
        private const val KEY_BLOCKED_SOCIAL = "blocked_social_media"
        private const val KEY_SW_SEVERITY = "smartwatch_severity"
        private const val KEY_SW_KEYWORDS = "smartwatch_keyword_lists"
        private const val KEY_BLOCK_DURATION = "block_duration_sec"
        private const val KEY_SEARCH_MONITOR = "search_monitor_level"
        private const val KEY_FUZZY_BLOCKING = "fuzzy_blocking"
    }
}
