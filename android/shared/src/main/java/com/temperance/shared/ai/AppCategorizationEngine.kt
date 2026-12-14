package com.temperance.shared.ai

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit

/**
 * AI-powered app categorization. Sends a batch of app names to Gemini
 * and gets back categorization decisions.
 *
 * Categories:
 *   allowed        — functional apps, no limit
 *   allowed_music  — music/podcast apps, no limit
 *   allowed_msg    — allowed messaging (WhatsApp, Signal, Slack, Teams)
 *   limited_shop   — shopping apps (30 min/day shared pool, grocery/book exempt)
 *   limited_food   — food delivery apps (30 min/day shared pool)
 *   limited_ai     — AI tools (30 min/day shared, image gen banned, Perplexity standalone)
 *   limited_browse — Perplexity only (30 min/day standalone)
 *   banned         — social media, browsers, streaming, games, recreational
 */
data class AppCategoryResult(
    val packageName: String,
    val appName: String,
    val category: String,
    val subcategory: String? = null,
    val dailyLimitMinutes: Int? = null,
    val reason: String = "",
    val exemptFromGroupLimit: Boolean = false,
)

class AppCategorizationEngine(private val apiKey: String) {

    private val client = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .build()

    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()
    private val JSON = "application/json; charset=utf-8".toMediaType()

    /**
     * Categorize a batch of apps. Returns one result per app.
     * Processes in batches of 15 to stay within token limits.
     */
    suspend fun categorize(apps: List<Pair<String, String>>): List<AppCategoryResult> {
        val results = mutableListOf<AppCategoryResult>()
        val batches = apps.chunked(15)
        for (batch in batches) {
            val batchResults = categorizeBatch(batch)
            results.addAll(batchResults)
        }
        return results
    }

    private fun categorizeBatch(apps: List<Pair<String, String>>): List<AppCategoryResult> {
        val appList = apps.joinToString("\n") { (pkg, name) -> "- $name ($pkg)" }

        val prompt = """You are an app categorization engine for Dominion Launcher, a phone management system that limits apps to intentional, productive use.

Categorize each of the following apps into exactly one category. Be strict — if in doubt, ban it.

CATEGORIES:
1. "allowed" — Purely functional apps: calculator, notes, maps, camera, files, settings, clock, calendar, contacts, phone, SMS, email, weather, banking, health/fitness tracking. NO limit.
2. "allowed_music" — Music apps (Spotify, Apple Music, YouTube Music, Tidal, etc.) and podcast apps (Pocket Casts, Overcast, etc.). NO limit.
3. "allowed_msg" — Messaging apps that are primarily functional/work: WhatsApp, Signal, Slack, Microsoft Teams, Telegram. NO limit.
4. "limited_shop" — Shopping apps: Amazon, eBay, Walmart, Target, Etsy, etc. 30 min/day shared pool. Mark grocery apps (Instacart, Walmart Grocery, Kroger) and book apps (Kindle, Libby, Audible) as exempt_from_group_limit=true.
5. "limited_food" — Food delivery: DoorDash, Uber Eats, Grubhub, etc. 30 min/day shared pool.
6. "limited_ai" — AI tools: ChatGPT, Claude, Gemini, etc. 30 min/day shared pool. EXCEPTION: AI image generation apps (Midjourney, DALL-E, Stable Diffusion, Dream, Wonder) must be "banned" instead. Perplexity gets its own category "limited_browse".
7. "limited_browse" — Perplexity AI only. 30 min/day standalone limit. This is the only web browsing alternative.
8. "banned" — Social media (ALL: Instagram, Facebook, Twitter/X, TikTok, Reddit, Snapchat, Pinterest, LinkedIn, Threads, BeReal, etc.), ALL browsers (Chrome, Firefox, Safari, Edge, Opera, Brave, Samsung Internet, etc.), ALL streaming (YouTube, Netflix, Hulu, Disney+, HBO, Twitch, etc.), ALL games, recreational messaging (Discord, TeamSpeak, etc.), any app that is primarily for entertainment or time-wasting.

RULES:
- ALL browsers are banned — no exceptions.
- ALL social media is banned — no exceptions.
- ALL streaming/video apps are banned — including YouTube.
- ALL games are banned.
- Discord and TeamSpeak are banned (recreational messaging).
- Google Voice Search / Google Quick Search Box / Google Assistant / Google app (com.google.android.googlequicksearchbox) is BANNED — it provides web browsing capability.
- Google Play Store (com.android.vending) is BANNED — app installs are managed by the launcher.
- Any app that can display arbitrary web content or search results (search apps, WebView wrappers, link openers) is BANNED.
- If an app seems like it could waste time but has functional use, categorize as the limited category that fits best.
- System apps for pure functionality (Settings, Files, Phone, Calculator) are "allowed".
- If unsure, ban it.

Apps to categorize:
$appList

Respond with a JSON array. Each element: {"pkg": "package.name", "name": "App Name", "category": "category_id", "reason": "one sentence", "exempt": false}
Only output the JSON array, no other text."""

        val body = """{"contents":[{"parts":[{"text":${moshi.adapter(String::class.java).toJson(prompt)}}]}],"generationConfig":{"temperature":0.1,"maxOutputTokens":4096}}"""

        val url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=$apiKey"

        val request = Request.Builder()
            .url(url)
            .post(body.toRequestBody(JSON))
            .build()

        return try {
            val response = client.newCall(request).execute()
            val raw = response.body?.string() ?: return apps.map { (pkg, name) -> fallback(pkg, name) }
            parseGeminiResponse(raw, apps)
        } catch (e: Exception) {
            // Fallback to hardcoded categorization
            apps.map { (pkg, name) -> fallback(pkg, name) }
        }
    }

    private fun parseGeminiResponse(
        raw: String,
        apps: List<Pair<String, String>>,
    ): List<AppCategoryResult> {
        return try {
            // Extract text from Gemini response
            val textStart = raw.indexOf("\"text\"")
            if (textStart < 0) return apps.map { fallback(it.first, it.second) }
            val contentStart = raw.indexOf("\"", textStart + 7) + 1
            val contentEnd = raw.indexOf("\"", contentStart + 1)
            var text = raw.substring(contentStart, contentEnd)
                .replace("\\n", "\n")
                .replace("\\\"", "\"")
                .replace("\\\\", "\\")

            // Extract JSON array from the text
            val jsonStart = text.indexOf("[")
            val jsonEnd = text.lastIndexOf("]") + 1
            if (jsonStart < 0 || jsonEnd <= jsonStart) return apps.map { fallback(it.first, it.second) }
            val jsonText = text.substring(jsonStart, jsonEnd)

            // Parse each object manually (avoid complex Moshi setup)
            val results = mutableListOf<AppCategoryResult>()
            val pattern = """\{[^}]+\}""".toRegex()
            for (match in pattern.findAll(jsonText)) {
                val obj = match.value
                val pkg = extractJsonString(obj, "pkg") ?: continue
                val name = extractJsonString(obj, "name") ?: pkg
                val category = extractJsonString(obj, "category") ?: "banned"
                val reason = extractJsonString(obj, "reason") ?: ""
                val exempt = obj.contains("\"exempt\"") && obj.contains("true")

                val validCategories = setOf(
                    "allowed", "allowed_music", "allowed_msg",
                    "limited_shop", "limited_food", "limited_ai", "limited_browse",
                    "banned"
                )
                val finalCat = if (category in validCategories) category else "banned"

                val limit = when (finalCat) {
                    "limited_shop", "limited_food", "limited_ai" -> 30
                    "limited_browse" -> 30
                    else -> null
                }

                results.add(AppCategoryResult(
                    packageName = pkg,
                    appName = name,
                    category = finalCat,
                    subcategory = finalCat.removePrefix("limited_").takeIf { finalCat.startsWith("limited_") },
                    dailyLimitMinutes = limit,
                    reason = reason,
                    exemptFromGroupLimit = exempt,
                ))
            }

            // Fill in any apps that AI missed
            val categorized = results.map { it.packageName }.toSet()
            for ((pkg, name) in apps) {
                if (pkg !in categorized) {
                    results.add(fallback(pkg, name))
                }
            }

            results
        } catch (e: Exception) {
            apps.map { fallback(it.first, it.second) }
        }
    }

    private fun extractJsonString(json: String, key: String): String? {
        val pattern = """"$key"\s*:\s*"([^"]*?)"""".toRegex()
        return pattern.find(json)?.groupValues?.get(1)
    }

    companion object {
        /**
         * Fallback categorization when AI is unavailable.
         * Uses package name heuristics.
         */
        fun fallback(pkg: String, name: String): AppCategoryResult {
            val lower = pkg.lowercase() + " " + name.lowercase()

            // Known banned categories
            val browserPkgs = setOf("com.android.chrome", "org.mozilla.firefox", "com.opera.browser",
                "com.brave.browser", "com.microsoft.emmx", "com.sec.android.app.sbrowser",
                "com.duckduckgo.mobile.android", "com.google.android.googlequicksearchbox",
                "com.google.android.apps.googleassistant", "com.google.android.launcher",
                "com.android.vending", "com.google.android.finsky")
            val socialPkgs = setOf("com.instagram.android", "com.facebook.katana", "com.twitter.android",
                "com.zhiliaoapp.musically", "com.reddit.frontpage", "com.snapchat.android",
                "com.pinterest", "com.linkedin.android", "com.bereal.ft")
            val streamingPkgs = setOf("com.google.android.youtube", "com.netflix.mediaclient",
                "com.hulu.plus", "com.disney.disneyplus", "tv.twitch.android.app",
                "com.amazon.avod", "com.hbo.hbonow")
            val gamePkgs = listOf("game", "games", "puzzle", "casino", "slot")
            val discordPkgs = setOf("com.discord", "com.teamspeak")

            return when {
                browserPkgs.any { pkg.startsWith(it) } -> AppCategoryResult(pkg, name, "banned", reason = "Browser")
                socialPkgs.any { pkg.startsWith(it) } -> AppCategoryResult(pkg, name, "banned", reason = "Social media")
                streamingPkgs.any { pkg.startsWith(it) } -> AppCategoryResult(pkg, name, "banned", reason = "Streaming")
                discordPkgs.any { pkg.startsWith(it) } -> AppCategoryResult(pkg, name, "banned", reason = "Recreational messaging")
                gamePkgs.any { it in lower } -> AppCategoryResult(pkg, name, "banned", reason = "Game")
                "spotify" in lower || "music" in lower || "podcast" in lower ->
                    AppCategoryResult(pkg, name, "allowed_music", reason = "Music/podcast")
                "whatsapp" in lower || "signal" in lower || "slack" in lower || "teams" in lower ->
                    AppCategoryResult(pkg, name, "allowed_msg", reason = "Functional messaging")
                "perplexity" in lower ->
                    AppCategoryResult(pkg, name, "limited_browse", dailyLimitMinutes = 30, reason = "Browser alternative")
                "chatgpt" in lower || "claude" in lower || "gemini" in lower ->
                    AppCategoryResult(pkg, name, "limited_ai", dailyLimitMinutes = 30, reason = "AI tool")
                "doordash" in lower || "ubereats" in lower || "grubhub" in lower ->
                    AppCategoryResult(pkg, name, "limited_food", dailyLimitMinutes = 30, reason = "Food delivery")
                "amazon" in lower || "ebay" in lower || "walmart" in lower ->
                    AppCategoryResult(pkg, name, "limited_shop", dailyLimitMinutes = 30, reason = "Shopping")
                else -> AppCategoryResult(pkg, name, "allowed", reason = "Functional app (default)")
            }
        }

        /** Optional API key — supply via BuildConfig/user settings; never hardcode in source. */
        const val GEMINI_API_KEY = ""
    }
}
