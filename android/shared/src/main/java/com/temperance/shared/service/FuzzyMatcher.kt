package com.temperance.shared.service

import android.util.Log

/**
 * Fuzzy URL matching ported from desktop smart_blocker.py.
 *
 * The "fuzziness" is base-name matching: if the second-level domain label
 * of a queried URL matches the base of any blocked domain, it's flagged as
 * a candidate. This catches domain-hopping (same site, different TLD)
 * rather than typo-squatting.
 *
 * On a match the monitor service asks the AI for confirmation before
 * blocking (to avoid false positives on legitimate domains that happen
 * to share a base name with a blocked one).
 */
class FuzzyMatcher {

    /** Set of blocked base names built from custom + imported domains. */
    private var blockedBases: Set<String> = emptySet()

    /** Domains already reviewed this session (avoid re-checking). */
    private val checkedDomains: MutableSet<String> = mutableSetOf()

    // ─── Exclusion lists ─────────────────────────────────────────

    companion object {
        private const val TAG = "FuzzyMatcher"

        /** Infrastructure substrings — skip any domain containing these. */
        private val INFRA_PATTERNS: Set<String> = setOf(
            "cdn.", "api.", "api-", "static.", "assets.", "fonts.", "auth.", "login.",
            "account.", "mail.", "smtp.", "cloud.", "storage.", "edge.", "proxy.",
            "relay.", "widget.", "metrics.", "track.", "sdk.", ".aws.", "s3.",
            "execute-api.", "cloudfront.", "akamai", "fastly", "googleapis",
            "googleusercontent", "gstatic", "anthropic.", "openai.", "brevo.",
            "mailjet.", "mailgun.", "sendgrid.", "proton.", "zendesk.", "intercom.",
            "vimeo.", "imgur.", "redditmedia.", "discord", "github.", "stripe.",
            "cloudflare", "mozilla.", "firefox.", "chrome.", "ubuntu.", "canonical.",
            "datadoghq.", "sentry.", "split.io", "customer.io", "planhat.",
            "userpilot.", "onetrust.", "in-addr.arpa", "ip6.arpa",
        )

        /** Generic words removed from the index to prevent false positives. */
        private val GENERIC_BASES: Set<String> = setOf(
            "mail", "email", "shop", "store", "cloud", "host", "server",
            "online", "site", "live", "play", "free", "best", "fast",
            "news", "info", "data", "tech", "link", "click", "track",
            "game", "games", "video", "media", "music", "sport", "sports",
            "money", "cash", "trade", "crypto", "market", "forex",
            "proxy", "download", "stream",
        )

        /** Well-known service names excluded unless explicitly user-blocked. */
        private val INFRA_BASES: Set<String> = setOf(
            "google", "amazon", "microsoft", "apple", "facebook", "twitter",
            "youtube", "wikipedia", "reddit", "github", "stackoverflow",
            "cloudflare", "akamai", "fastly", "discord", "discordapp", "twitch",
            "mozilla", "firefox", "chrome", "android", "windows", "linux",
            "python", "docker", "ubuntu", "debian", "anthropic", "openai",
            "proton", "protonmail", "brevo", "mailjet", "sendgrid", "mailgun",
            "stripe", "zendesk", "intercom", "slack", "zoom", "notion",
            "figma", "vercel", "netlify", "heroku", "digitalocean",
            "spotify", "steam", "valve", "telegram",
        )

        private const val MIN_BASE_LEN_CUSTOM = 4
        private const val MIN_BASE_LEN_BLOCKLIST = 5
        private const val MIN_BASE_LEN_QUERY = 4
    }

    // ─── Index building ──────────────────────────────────────────

    /**
     * Rebuild the base-name index from custom blocked domains and imported
     * blocklist domains.
     */
    fun rebuildIndex(
        customDomains: List<String>,
        blocklistDomains: List<String> = emptyList(),
    ) {
        val customBases = customDomains
            .map(::extractBase)
            .filter { it.length >= MIN_BASE_LEN_CUSTOM }
            .toSet()

        val blocklistBases = blocklistDomains
            .map(::extractBase)
            .filter { it.length >= MIN_BASE_LEN_BLOCKLIST }
            .toSet()

        val bases = (customBases + blocklistBases).toMutableSet()
        bases.removeAll(GENERIC_BASES)
        // Remove well-known infra bases UNLESS the user explicitly blocked them
        bases.removeAll(INFRA_BASES - customBases)

        blockedBases = bases
        Log.d(TAG, "Rebuilt index: ${bases.size} base names")
    }

    // ─── Query ───────────────────────────────────────────────────

    /**
     * Check if a domain fuzzy-matches a blocked base name. Returns the
     * matched base name if so, null otherwise.
     *
     * Does NOT call AI — the caller is responsible for AI confirmation.
     */
    fun checkDomain(
        domain: String,
        directlyBlockedDomains: Set<String>,
    ): String? {
        val lc = domain.lowercase()

        // Infrastructure check: skip domains with infrastructure patterns
        for (pattern in INFRA_PATTERNS) {
            if (pattern in lc) return null
        }

        val base = extractBase(lc)
        if (base.length < MIN_BASE_LEN_QUERY) return null
        if (base !in blockedBases) return null

        // If the domain is already directly blocked, no need to fuzzy-flag it
        val cleaned = lc.removePrefix("www.")
        if (cleaned in directlyBlockedDomains) return null

        // Already checked this session
        if (!checkedDomains.add(cleaned)) return null

        return base
    }

    /** Clear session-scoped checked domain set (e.g., on service restart). */
    fun clearSession() {
        checkedDomains.clear()
    }

    // ─── Helpers ─────────────────────────────────────────────────

    /**
     * Extract the second-level domain label.
     * "www.fmovies.co" -> "fmovies", "sub.example.com" -> "example"
     */
    private fun extractBase(domain: String): String {
        val parts = domain.lowercase().trim().split(".")
        val cleaned = if (parts.firstOrNull() == "www") parts.drop(1) else parts
        return if (cleaned.size >= 2) cleaned[cleaned.size - 2] else domain.lowercase()
    }
}
