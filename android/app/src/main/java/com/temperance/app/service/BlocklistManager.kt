package com.temperance.app.service

import android.content.Context
import android.util.Log
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/**
 * Downloads and manages remote URL blocklists, mirroring desktop dns_manager.py.
 *
 * Blocklist sources per category (same as desktop config.py):
 *   - adult: StevenBlack/hosts porn-only
 *   - piracy: blocklistproject + nextdns torrent/streaming/warez/file-hosting/proxies
 *   - gambling: blocklistproject gambling
 *   - drugs: blocklistproject drugs
 *
 * Domains are stored in flat files on disk and loaded into memory as sets
 * keyed by category. The fuzzy matcher also consumes the full domain list
 * for base-name indexing.
 *
 * Also maintains a mapping of well-known app package names to blocked
 * services, so apps like "com.pornhub.android" are blocked even without
 * a URL being visible.
 */
class BlocklistManager(private val context: Context) {

    /** In-memory domain sets keyed by category. */
    private var domainsByCategory: Map<String, Set<String>> = emptyMap()

    /** Flat set of all blocked domains across categories. */
    private var allDomains: Set<String> = emptySet()

    /** Domain → category lookup. */
    private var domainCategory: Map<String, String> = emptyMap()

    private val blocklistDir: File
        get() = File(context.filesDir, "blocklists")

    companion object {
        private const val TAG = "BlocklistManager"
        private const val REFRESH_INTERVAL_MS = 24L * 60 * 60 * 1000 // 24 hours

        /**
         * Remote blocklist URLs per category, matching desktop config.py.
         */
        val CATEGORY_BLOCKLISTS: Map<String, CategoryUrls> = mapOf(
            "adult" to CategoryUrls(
                hosts = listOf(
                    "https://raw.githubusercontent.com/StevenBlack/hosts/master/alternates/porn-only/hosts",
                ),
            ),
            "piracy" to CategoryUrls(
                hosts = listOf(
                    "https://raw.githubusercontent.com/blocklistproject/Lists/master/piracy.txt",
                ),
                domains = listOf(
                    "https://raw.githubusercontent.com/nextdns/piracy-blocklists/master/torrent-websites",
                    "https://raw.githubusercontent.com/nextdns/piracy-blocklists/master/streaming-video",
                    "https://raw.githubusercontent.com/nextdns/piracy-blocklists/master/warez",
                    "https://raw.githubusercontent.com/nextdns/piracy-blocklists/master/file-hosting",
                    "https://raw.githubusercontent.com/nextdns/piracy-blocklists/master/proxies",
                ),
            ),
            "gambling" to CategoryUrls(
                hosts = listOf(
                    "https://raw.githubusercontent.com/blocklistproject/Lists/master/gambling.txt",
                ),
            ),
            "drugs" to CategoryUrls(
                hosts = listOf(
                    "https://raw.githubusercontent.com/blocklistproject/Lists/master/drugs.txt",
                ),
            ),
        )

        /**
         * Well-known app package names mapped to blocked service domains.
         * If the package name of the foreground app matches, we block it
         * under the corresponding category — even without a visible URL.
         */
        private val APP_PACKAGE_TO_SERVICE: Map<String, Pair<String, String>> = mapOf(
            // Adult
            "com.pornhub.android" to ("pornhub.com" to "adult"),
            "com.xvideos.app" to ("xvideos.com" to "adult"),
            "com.xnxx.app" to ("xnxx.com" to "adult"),
            "com.onlyfans.app" to ("onlyfans.com" to "adult"),
            "com.chaturbate.android" to ("chaturbate.com" to "adult"),
            "com.stripchat.app" to ("stripchat.com" to "adult"),
            "com.tinder" to ("tinder.com" to "adult"),
            "com.grindr.android" to ("grindr.com" to "adult"),
            // Gambling
            "com.draftkings.sportsbook" to ("draftkings.com" to "gambling"),
            "com.fanduel.sportsbook" to ("fanduel.com" to "gambling"),
            "com.bet365" to ("bet365.com" to "gambling"),
            "com.betmgm.app" to ("betmgm.com" to "gambling"),
            "com.pokerstars.app" to ("pokerstars.com" to "gambling"),
            "com.caesars.sportsbook" to ("caesars.com" to "gambling"),
            "com.stake.app" to ("stake.com" to "gambling"),
            // Piracy
            "org.proninyaroslav.libretorrent" to ("torrent" to "piracy"),
            "com.utorrent.client" to ("utorrent.com" to "piracy"),
            "com.bittorrent.client" to ("bittorrent.com" to "piracy"),
            "org.transdroid" to ("torrent" to "piracy"),
            "com.flud" to ("torrent" to "piracy"),
            "com.deluge.torrent" to ("torrent" to "piracy"),
        )

        /**
         * Infrastructure whitelist suffixes — never block these even if they
         * appear in a blocklist (matches desktop dns_manager._WHITELIST_SUFFIXES).
         */
        private val WHITELIST_SUFFIXES = setOf(
            "googleapis.com", "googleusercontent.com", "gstatic.com",
            "google.com", "google-analytics.com", "googlesyndication.com",
            "apple.com", "icloud.com", "mzstatic.com",
            "microsoft.com", "windows.com", "office.com",
            "github.com", "githubusercontent.com",
            "cloudflare.com", "cloudfront.net",
            "amazonaws.com", "aws.amazon.com",
            "akamaihd.net", "akamai.net",
            "fastly.net", "fastlylb.net",
        )
    }

    data class CategoryUrls(
        val hosts: List<String> = emptyList(),
        val domains: List<String> = emptyList(),
    )

    /**
     * Download blocklists if we haven't in the last 24 hours, then load into memory.
     */
    fun refreshIfNeeded() {
        val lastRefresh = context.getSharedPreferences("blocklist_meta", Context.MODE_PRIVATE)
            .getLong("last_refresh", 0)
        val now = System.currentTimeMillis()

        if (now - lastRefresh > REFRESH_INTERVAL_MS || allDomains.isEmpty()) {
            download()
            context.getSharedPreferences("blocklist_meta", Context.MODE_PRIVATE)
                .edit().putLong("last_refresh", now).apply()
        }
        loadIntoMemory()
    }

    /**
     * Download all remote blocklists to local storage.
     */
    private fun download() {
        blocklistDir.mkdirs()

        for ((category, urls) in CATEGORY_BLOCKLISTS) {
            val catDir = File(blocklistDir, category)
            catDir.mkdirs()

            urls.hosts.forEachIndexed { i, url ->
                downloadFile(url, File(catDir, "hosts_$i.txt"))
            }
            urls.domains.forEachIndexed { i, url ->
                downloadFile(url, File(catDir, "domains_$i.txt"))
            }
        }
    }

    private fun downloadFile(urlStr: String, dest: File) {
        val tempFile = File(dest.parent, dest.name + ".tmp")
        try {
            Log.d(TAG, "Downloading: $urlStr")
            val conn = URL(urlStr).openConnection() as HttpURLConnection
            conn.connectTimeout = 30_000
            conn.readTimeout = 30_000
            conn.inputStream.use { input ->
                tempFile.outputStream().use { output ->
                    input.copyTo(output)
                }
            }
            if (tempFile.length() > 0) {
                tempFile.renameTo(dest)
                Log.d(TAG, "Saved ${dest.name} (${dest.length()} bytes)")
            } else {
                tempFile.delete()
                Log.w(TAG, "Downloaded empty file for $urlStr — keeping previous version")
            }
        } catch (e: Exception) {
            tempFile.delete()
            Log.w(TAG, "Failed to download $urlStr: $e")
        }
    }

    /**
     * Parse downloaded blocklist files into memory.
     */
    private fun loadIntoMemory() {
        val byCategory = mutableMapOf<String, MutableSet<String>>()
        val catMap = mutableMapOf<String, String>()

        for ((category, _) in CATEGORY_BLOCKLISTS) {
            val catDir = File(blocklistDir, category)
            if (!catDir.isDirectory) continue

            val domains = mutableSetOf<String>()
            catDir.listFiles()?.forEach { file ->
                parseBlocklistFile(file, domains)
            }

            // Apply infrastructure whitelist
            val filtered = domains.filter { d -> !isWhitelisted(d) }.toMutableSet()
            byCategory[category] = filtered
            for (d in filtered) {
                if (d !in catMap) catMap[d] = category
            }
        }

        domainsByCategory = byCategory
        domainCategory = catMap
        allDomains = byCategory.values.flatten().toSet()
        Log.i(TAG, "Loaded ${allDomains.size} domains from blocklists")
    }

    /**
     * Parse a single blocklist file. Handles both hosts-format
     * (0.0.0.0/127.0.0.1 domain) and plain domain lists.
     */
    private fun parseBlocklistFile(file: File, domains: MutableSet<String>) {
        try {
            file.forEachLine { line ->
                val trimmed = line.trim()
                if (trimmed.isEmpty() || trimmed.startsWith("#")) return@forEachLine
                val parts = trimmed.split(Regex("\\s+"))
                val domain = if (parts.size >= 2 && parts[0] in listOf("0.0.0.0", "127.0.0.1")) {
                    parts[1].lowercase()
                } else {
                    parts[0].lowercase()
                }
                if (isValidDomain(domain)) {
                    domains.add(domain.removePrefix("www."))
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Error reading ${file.name}: $e")
        }
    }

    private fun isValidDomain(domain: String): Boolean {
        if (domain.isEmpty() || domain == "localhost") return false
        if (!domain.contains('.')) return false
        if (domain.any { it !in "abcdefghijklmnopqrstuvwxyz0123456789.-_" }) return false
        return true
    }

    private fun isWhitelisted(domain: String): Boolean {
        return WHITELIST_SUFFIXES.any { domain.endsWith(it) }
    }

    // ─── Query methods ──────────────────────────────────────────

    /**
     * Check if a domain is in a blocklist for any enabled category.
     * Returns the category name if blocked, null otherwise.
     */
    fun checkDomain(domain: String, enabledCategories: Set<String>): String? {
        val cleaned = domain.lowercase().removePrefix("www.")
        val cat = domainCategory[cleaned]
        if (cat != null && cat in enabledCategories) return cat

        // Also check with www prefix
        val withWww = "www.$cleaned"
        val catWww = domainCategory[withWww]
        if (catWww != null && catWww in enabledCategories) return catWww

        // Suffix check for subdomains (e.g., m.pornhub.com matches pornhub.com)
        for ((blockedDomain, blockedCat) in domainCategory) {
            if (blockedCat !in enabledCategories) continue
            if (cleaned.endsWith(".$blockedDomain")) return blockedCat
        }

        return null
    }

    /**
     * Check if an app's package name maps to a known blocked service.
     * Returns the category if the app should be blocked, null otherwise.
     */
    fun checkAppPackage(packageName: String, enabledCategories: Set<String>): String? {
        val mapping = APP_PACKAGE_TO_SERVICE[packageName] ?: return null
        val (_, category) = mapping
        if (category !in enabledCategories) return null

        // Verify the service domain is actually in our blocklist or is a known service
        return category
    }

    /**
     * Get all domains across all categories (for fuzzy matcher indexing).
     */
    fun getAllDomains(): List<String> = allDomains.toList()

    /**
     * Get the category for a base name (used by fuzzy matcher to pass
     * category to the block overlay).
     */
    fun getCategoryForBase(baseName: String): String? {
        // Find any domain whose base matches and return its category
        for ((domain, category) in domainCategory) {
            val parts = domain.split(".")
            val base = if (parts.firstOrNull() == "www") {
                parts.getOrNull(1) ?: domain
            } else if (parts.size >= 2) {
                parts[parts.size - 2]
            } else {
                domain
            }
            if (base == baseName) return category
        }
        return null
    }
}
