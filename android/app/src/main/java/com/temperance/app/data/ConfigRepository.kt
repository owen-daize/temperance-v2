package com.temperance.app.data

import android.content.Context
import androidx.core.content.edit

/**
 * Mirrors config.py on desktop. Lightweight key/value layer backed by
 * SharedPreferences — chosen over DataStore for the non-async getters
 * (the accessibility service hot-path can't suspend).
 *
 * Three accountability levels:
 *   unsafe  — blocker runs, but no partner alerts, no approval needed
 *   moderate — partner gets alerts, approval needed to lower level
 *   strict  — partner gets alerts, approval needed for ALL settings changes
 *
 * Challenge layer is an independent toggle. When on, changes that weaken
 * protection require completing challenges. Turning it off also requires
 * challenges. If no challenges are configured AND no partner, settings
 * remain freely accessible.
 */
class ConfigRepository(context: Context) {

    private val prefs = context.getSharedPreferences("temperance", Context.MODE_PRIVATE)

    @Volatile
    private var cachedCategories: Set<String>? = null

    // ---- Accountability level ----

    var accountabilityLevel: String
        get() {
            val stored = prefs.getString(KEY_LEVEL, DEFAULT_LEVEL) ?: DEFAULT_LEVEL
            // Migrate "locked" → "unsafe" for users who had the old level
            if (stored == "locked") return "unsafe"
            return if (stored in ALLOWED_LEVELS) stored else DEFAULT_LEVEL
        }
        set(value) {
            if (value !in ALLOWED_LEVELS) return
            prefs.edit { putString(KEY_LEVEL, value) }
        }

    /** True when partner is involved (moderate or strict). */
    fun isPartnerMode(): Boolean = accountabilityLevel in setOf("moderate", "strict")

    /** True when ALL settings changes require partner approval. */
    fun isStrictMode(): Boolean = accountabilityLevel == "strict"

    /** Whether a partner email is configured. */
    fun hasPartner(): Boolean = !partnerEmail.isNullOrBlank()

    // ---- Challenge layer ----

    /**
     * Challenge layer is an independent toggle. When on:
     *   - Weakening any block setting requires completing challenges
     *   - Turning off the challenge layer itself requires challenges
     *   - If no challenges configured AND no partner, settings are free
     */
    var challengeLayerEnabled: Boolean
        get() = prefs.getBoolean(KEY_CHALLENGE_LAYER, false)
        set(v) = prefs.edit { putBoolean(KEY_CHALLENGE_LAYER, v) }.let { }

    /**
     * Returns true if changes that weaken protection actually need gating.
     * False if challenge layer is on but there's nothing to gate with
     * (no challenges configured and no partner).
     */
    fun isGatingActive(): Boolean {
        if (!challengeLayerEnabled) return false
        // Check if any challenges are configured
        val hasChallenges = getBoolean("chal_master", false)
        if (hasChallenges) return true
        // No challenges — fall back to partner
        if (hasPartner()) return true
        // Nothing to gate with
        return false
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
            cachedCategories?.let { return it.joinToString(",") }
            val raw = prefs.getString(KEY_ENABLED_CATEGORIES, null)
            if (raw.isNullOrBlank()) return DEFAULT_CATEGORIES.joinToString(",").also { cachedCategories = DEFAULT_CATEGORIES }
            val parsed = raw.split(",")
                .map { it.trim() }
                .filter { it in VALID_CATEGORIES }
                .toSet()
                .ifEmpty { DEFAULT_CATEGORIES }
            cachedCategories = parsed
            return parsed.joinToString(",")
        }
        set(value) {
            val validated = value.split(",")
                .map { it.trim() }
                .filter { it in VALID_CATEGORIES }
                .toMutableSet()
            validated.add("adult") // enforce adult always on
            prefs.edit { putString(KEY_ENABLED_CATEGORIES, validated.joinToString(",")) }
            cachedCategories = validated.toSet()
        }

    fun enabledCategorySet(): Set<String> {
        cachedCategories?.let { return it }
        return enabledCategories.split(",").filter { it.isNotBlank() }.toSet()
    }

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
     * "adult" is always on. In strict severity ALL lists are forced on.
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

    // ---- Display ----

    /** "system", "dark", or "light" */
    var themeMode: String
        get() = prefs.getString(KEY_THEME_MODE, "system") ?: "system"
        set(v) = prefs.edit { putString(KEY_THEME_MODE, v) }.let { }

    /** true = 24h, false = 12h */
    var use24HourTime: Boolean
        get() = prefs.getBoolean(KEY_TIME_FORMAT, true)
        set(v) = prefs.edit { putBoolean(KEY_TIME_FORMAT, v) }.let { }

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

    // ---- Temperance v2 persistent state (shared across UI, Service, Receivers, Watchdog) ----

    @Volatile
    private var cachedV2Exempt: Set<String>? = null

    @Volatile
    private var cachedV2RedactionTerms: List<String>? = null

    var v2StoppedByUser: Boolean
        get() = prefs.getBoolean(KEY_V2_STOPPED_BY_USER, false)
        set(v) = prefs.edit { putBoolean(KEY_V2_STOPPED_BY_USER, v) }.let { }

    var v2ExemptPackages: Set<String>
        get() {
            cachedV2Exempt?.let { return it }
            val stored = prefs.getStringSet(KEY_V2_EXEMPT_PACKAGES, emptySet())
                ?.map { it.trim().lowercase() }
                ?.filter { it.isNotBlank() }
                ?.toSet()
                ?: emptySet()
            cachedV2Exempt = stored
            return stored
        }
        set(value) {
            val clean = value.map { it.trim().lowercase() }.filter { it.isNotBlank() }.toSet()
            cachedV2Exempt = clean
            prefs.edit { putStringSet(KEY_V2_EXEMPT_PACKAGES, clean) }
        }

    var v2PiiScrubbingEnabled: Boolean
        get() = prefs.getBoolean(KEY_V2_PII_SCRUBBING, true)
        set(v) = prefs.edit { putBoolean(KEY_V2_PII_SCRUBBING, v) }.let { }

    var v2PersonalRedactionTerms: List<String>
        get() {
            cachedV2RedactionTerms?.let { return it }
            val raw = prefs.getString(KEY_V2_REDACTION_TERMS, "") ?: ""
            val list = raw.split("\n").map { it.trim() }.filter { it.length >= 3 }
            cachedV2RedactionTerms = list
            return list
        }
        set(value) {
            val clean = value.map { it.trim() }.filter { it.length >= 3 }
            cachedV2RedactionTerms = clean
            prefs.edit { putString(KEY_V2_REDACTION_TERMS, clean.joinToString("\n")) }
        }

    var lastBootA11yAlertAt: Long
        get() = prefs.getLong(KEY_LAST_BOOT_A11Y_ALERT, 0L)
        set(v) = prefs.edit { putLong(KEY_LAST_BOOT_A11Y_ALERT, v) }.let { }

    var lastWatchdogAlertAt: Long
        get() = prefs.getLong(KEY_LAST_WATCHDOG_ALERT, 0L)
        set(v) = prefs.edit { putLong(KEY_LAST_WATCHDOG_ALERT, v) }.let { }

    companion object {
        const val DEFAULT_LEVEL = "unsafe"
        val ALLOWED_LEVELS = setOf("unsafe", "moderate", "strict")
        val ALLOWED_SEVERITIES = setOf("low", "moderate", "strict")
        val ALLOWED_SEARCH_LEVELS = setOf("off", "email", "block")
        val VALID_CATEGORIES = setOf("adult", "piracy", "gambling", "drugs")
        val DEFAULT_CATEGORIES = setOf("adult")

        private const val KEY_LEVEL = "accountability_level"
        private const val KEY_CHALLENGE_LAYER = "challenge_layer_enabled"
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
        private const val KEY_TIME_FORMAT = "use_24h_time"
        private const val KEY_AI_BASE_URL = "ai_base_url"
        private const val KEY_ENABLED_CATEGORIES = "enabled_categories"
        private const val KEY_BLOCKED_SOCIAL = "blocked_social_media"
        private const val KEY_SW_SEVERITY = "smartwatch_severity"
        private const val KEY_SW_KEYWORDS = "smartwatch_keyword_lists"
        private const val KEY_BLOCK_DURATION = "block_duration_sec"
        private const val KEY_SEARCH_MONITOR = "search_monitor_level"
        private const val KEY_FUZZY_BLOCKING = "fuzzy_blocking"
        private const val KEY_V2_STOPPED_BY_USER = "v2_stopped_by_user"
        private const val KEY_V2_EXEMPT_PACKAGES = "v2_exempt_packages"
        private const val KEY_V2_PII_SCRUBBING = "v2_pii_scrubbing"
        private const val KEY_V2_REDACTION_TERMS = "v2_personal_redaction_terms"
        private const val KEY_LAST_BOOT_A11Y_ALERT = "last_boot_a11y_alert_at"
        private const val KEY_LAST_WATCHDOG_ALERT = "last_watchdog_alert_at"
    }
}
