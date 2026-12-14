package com.temperance.app.ai

import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import com.temperance.app.data.BlocklistKeywords
import com.temperance.app.data.ConfigRepository
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit

/**
 * AI analysis of visible text from the AccessibilityService.
 *
 * Port of ai_provider.py on desktop — same system prompt (abridged) and
 * same verdict schema: "safe" / "flagged" / "uncertain" with a reason.
 *
 * Supports: Gemini (default), Anthropic, OpenAI, and custom
 * OpenAI-compatible endpoints (Groq, Together, local LLMs).
 */
class AIProvider(private val config: ConfigRepository) {

    data class Verdict(
        val category: String,  // "safe" | "flagged" | "uncertain"
        val reason: String,
        val confidence: Double,
    )

    private val moshi: Moshi = Moshi.Builder()
        .add(KotlinJsonAdapterFactory())
        .build()

    private val http: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    /** Build the severity-aware system prompt based on current config. */
    private fun systemPrompt(): String {
        val severity = config.smartwatchSeverity
        val enabled = config.smartwatchKeywordListSet()
        val prompt = StringBuilder(BlocklistKeywords.buildSeverityPrompt(severity, enabled))

        // Inject blocked social media platforms so AI catches them in browsers/webviews
        val blockedSocial = config.blockedSocialMediaSet()
        if (blockedSocial.isNotEmpty()) {
            val labels = BlocklistKeywords.SOCIAL_MEDIA_SITES
                .filter { it.id in blockedSocial }
                .joinToString(", ") { it.label }
            prompt.appendLine()
            prompt.appendLine("SOCIAL MEDIA BLOCKS (user-configured):")
            prompt.appendLine("The user has explicitly blocked these platforms: $labels.")
            prompt.appendLine("If the content is from any of these platforms (even if clean), mark as flagged.")
            prompt.appendLine("Set category to \"flagged\" and reason to \"Blocked social media platform\".")
        }

        return prompt.toString()
    }

    suspend fun classify(packageName: String, url: String?, visibleText: String): Verdict =
        withContext(Dispatchers.IO) {
            val key = config.aiApiKey ?: return@withContext Verdict("safe", "no api key", 0.0)
            val truncated = visibleText.take(6000)
            val userPrompt = buildString {
                appendLine("App: $packageName")
                if (!url.isNullOrBlank()) appendLine("URL: $url")
                appendLine("Visible text (first 6000 chars):")
                appendLine("---")
                appendLine(truncated)
            }

            val result = classifyOnce(key, userPrompt)
            // Retry once on unparseable/uncertain with error
            if (result.category == "uncertain" && (result.reason.startsWith("unparseable") || result.reason.startsWith("parse error"))) {
                android.util.Log.i("AIProvider", "Retrying after unparseable response")
                val retry = classifyOnce(key, userPrompt)
                if (retry.category != "uncertain") return@withContext retry
            }
            result
        }

    private fun classifyOnce(key: String, userPrompt: String): Verdict =
        when (config.aiProvider) {
            "gemini" -> classifyGemini(key, userPrompt)
            "openai" -> classifyOpenAI(key, userPrompt, "https://api.openai.com/v1/chat/completions")
            "custom" -> {
                val baseUrl = config.aiBaseUrl?.trimEnd('/') ?: "https://api.openai.com/v1"
                classifyOpenAI(key, userPrompt, "$baseUrl/chat/completions")
            }
            else -> classifyAnthropic(key, userPrompt)
        }

    /** Test connection by classifying a safe string. Returns (ok, message). */
    suspend fun testConnection(): Pair<Boolean, String> = withContext(Dispatchers.IO) {
        try {
            val verdict = classify("com.test", null, "Hello, this is a test.")
            if (verdict.reason.startsWith("no api key")) {
                Pair(false, "No API key configured")
            } else if (verdict.reason.startsWith("error:") || verdict.reason.startsWith("api ")) {
                Pair(false, verdict.reason)
            } else {
                Pair(true, "${config.aiProvider} / ${config.aiModel} — OK")
            }
        } catch (e: Exception) {
            Pair(false, "Error: ${e.message}")
        }
    }

    // ---- Gemini ----

    private fun classifyGemini(apiKey: String, userPrompt: String): Verdict {
        val model = config.aiModel.ifBlank { DEFAULT_MODEL_GEMINI }
        val payload = mapOf(
            "system_instruction" to mapOf("parts" to listOf(mapOf("text" to systemPrompt()))),
            "contents" to listOf(
                mapOf("parts" to listOf(mapOf("text" to userPrompt))),
            ),
            "generationConfig" to mapOf(
                "temperature" to 0.0,
                "maxOutputTokens" to 256,
            ),
        )
        val type = Types.newParameterizedType(Map::class.java, String::class.java, Any::class.java)
        val body = moshi.adapter<Map<String, Any?>>(type).toJson(payload).toRequestBody(JSON)
        val url = "https://generativelanguage.googleapis.com/v1beta/models/$model:generateContent?key=$apiKey"
        val req = Request.Builder().url(url).post(body).build()
        return try {
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return Verdict("uncertain", "api ${resp.code}", 0.0)
                val text = extractGeminiText(resp.body?.string() ?: "")
                parseVerdict(text)
            }
        } catch (e: Exception) {
            Verdict("uncertain", "error: ${e.message}", 0.0)
        }
    }

    // ---- Anthropic ----

    private fun classifyAnthropic(apiKey: String, userPrompt: String): Verdict {
        val model = config.aiModel.ifBlank { DEFAULT_MODEL_ANTHROPIC }
        val payload = mapOf(
            "model" to model,
            "max_tokens" to 256,
            "system" to systemPrompt(),
            "messages" to listOf(
                mapOf("role" to "user", "content" to userPrompt),
            ),
        )
        val type = Types.newParameterizedType(Map::class.java, String::class.java, Any::class.java)
        val body = moshi.adapter<Map<String, Any?>>(type).toJson(payload).toRequestBody(JSON)
        val req = Request.Builder()
            .url("https://api.anthropic.com/v1/messages")
            .header("x-api-key", apiKey)
            .header("anthropic-version", "2023-06-01")
            .post(body)
            .build()
        return try {
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return Verdict("uncertain", "api ${resp.code}", 0.0)
                val text = extractAnthropicText(resp.body?.string() ?: "")
                parseVerdict(text)
            }
        } catch (e: Exception) {
            Verdict("uncertain", "error: ${e.message}", 0.0)
        }
    }

    // ---- OpenAI / OpenAI-compatible (also used by custom) ----

    private fun classifyOpenAI(apiKey: String, userPrompt: String, endpoint: String): Verdict {
        val model = config.aiModel.ifBlank { DEFAULT_MODEL_OPENAI }
        val payload = mapOf(
            "model" to model,
            "messages" to listOf(
                mapOf("role" to "system", "content" to systemPrompt()),
                mapOf("role" to "user", "content" to userPrompt),
            ),
            "temperature" to 0.0,
            "max_tokens" to 256,
        )
        val type = Types.newParameterizedType(Map::class.java, String::class.java, Any::class.java)
        val body = moshi.adapter<Map<String, Any?>>(type).toJson(payload).toRequestBody(JSON)
        val req = Request.Builder()
            .url(endpoint)
            .header("Authorization", "Bearer $apiKey")
            .post(body)
            .build()
        return try {
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return Verdict("uncertain", "api ${resp.code}", 0.0)
                val text = extractOpenAIText(resp.body?.string() ?: "")
                parseVerdict(text)
            }
        } catch (e: Exception) {
            Verdict("uncertain", "error: ${e.message}", 0.0)
        }
    }

    // ---- Response extraction ----

    private fun extractGeminiText(raw: String): String {
        // Shape: { "candidates": [{ "content": { "parts": [{ "text": "..." }] } }] }
        return try {
            val adapter = moshi.adapter(Map::class.java)
            val map = adapter.fromJson(raw) ?: return ""
            val candidates = map["candidates"] as? List<*> ?: return ""
            val first = candidates.firstOrNull() as? Map<*, *> ?: return ""
            val content = first["content"] as? Map<*, *> ?: return ""
            val parts = content["parts"] as? List<*> ?: return ""
            val part = parts.firstOrNull() as? Map<*, *> ?: return ""
            (part["text"] as? String) ?: ""
        } catch (_: Exception) { "" }
    }

    private fun extractAnthropicText(raw: String): String {
        return try {
            val adapter = moshi.adapter(Map::class.java)
            val map = adapter.fromJson(raw) ?: return ""
            val content = map["content"] as? List<*> ?: return ""
            val first = content.firstOrNull() as? Map<*, *> ?: return ""
            (first["text"] as? String) ?: ""
        } catch (_: Exception) { "" }
    }

    private fun extractOpenAIText(raw: String): String {
        return try {
            val adapter = moshi.adapter(Map::class.java)
            val map = adapter.fromJson(raw) ?: return ""
            val choices = map["choices"] as? List<*> ?: return ""
            val first = choices.firstOrNull() as? Map<*, *> ?: return ""
            val msg = first["message"] as? Map<*, *> ?: return ""
            (msg["content"] as? String) ?: ""
        } catch (_: Exception) { "" }
    }

    private fun parseVerdict(raw: String): Verdict {
        var text = raw.trim()
        // Strip markdown code fences
        if (text.startsWith("```")) {
            text = text.substringAfter("\n").substringBeforeLast("```").trim()
        }
        val jsonStart = text.indexOf('{')
        val jsonEnd = text.lastIndexOf('}')
        if (jsonStart < 0 || jsonEnd <= jsonStart) {
            android.util.Log.w("AIProvider", "unparseable response (no JSON): ${raw.take(200)}")
            return Verdict("uncertain", "unparseable: ${raw.take(80)}", 0.0)
        }
        val snippet = text.substring(jsonStart, jsonEnd + 1)
        return try {
            val adapter = moshi.adapter(Map::class.java)
            val map = adapter.fromJson(snippet) ?: return Verdict("uncertain", "empty", 0.0)
            Verdict(
                category = (map["category"] as? String)?.lowercase() ?: "uncertain",
                reason = (map["reason"] as? String) ?: "",
                confidence = (map["confidence"] as? Number)?.toDouble() ?: 0.5,
            )
        } catch (e: Exception) {
            // Try regex fallback for malformed JSON
            try {
                val catMatch = Regex(""""category"\s*:\s*"(\w+)"""").find(snippet)
                val reasonMatch = Regex(""""reason"\s*:\s*"([^"]+)"""").find(snippet)
                val confMatch = Regex(""""confidence"\s*:\s*([\d.]+)""").find(snippet)
                if (catMatch != null) {
                    return Verdict(
                        category = catMatch.groupValues[1].lowercase(),
                        reason = reasonMatch?.groupValues?.get(1) ?: "",
                        confidence = confMatch?.groupValues?.get(1)?.toDoubleOrNull() ?: 0.5,
                    )
                }
            } catch (_: Exception) { }
            android.util.Log.w("AIProvider", "parse error for: ${snippet.take(200)}", e)
            Verdict("uncertain", "parse error: ${e.message}", 0.0)
        }
    }

    companion object {
        private val JSON = "application/json; charset=utf-8".toMediaType()

        const val DEFAULT_MODEL_GEMINI = "gemini-2.5-flash"
        const val DEFAULT_MODEL_ANTHROPIC = "claude-haiku-4-5-20251001"
        const val DEFAULT_MODEL_OPENAI = "gpt-4o-mini"

        fun defaultModelFor(provider: String): String = when (provider) {
            "gemini" -> DEFAULT_MODEL_GEMINI
            "openai", "custom" -> DEFAULT_MODEL_OPENAI
            "anthropic" -> DEFAULT_MODEL_ANTHROPIC
            else -> DEFAULT_MODEL_ANTHROPIC
        }
    }
}
