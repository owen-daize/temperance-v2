package com.temperance.app.data

import android.util.Log
import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import com.temperance.app.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit

/**
 * Web sync + partner/approval API. Talks to the same endpoints that
 * web_sync.py + approval.py hit on desktop: temperance-app.vercel.app.
 *
 * Endpoints (already live):
 *   POST /api/sync            — push config + event counts
 *   POST /api/approval/request — request partner approval for a protected action
 *   GET  /api/approval/:id    — poll approval status
 *   POST /api/alert           — send partner-notification email
 */
class WebSyncClient(private val config: ConfigRepository) {

    private val moshi: Moshi = Moshi.Builder()
        .add(KotlinJsonAdapterFactory())
        .build()

    private val http: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .build()

    /**
     * The webapp endpoints use two auth conventions:
     *   /api/sync  → x-api-key header (device API key)
     *   /api/alert → Authorization: Bearer or x-api-key
     * We send both so the same token works with every endpoint.
     */
    private fun Request.Builder.applyAuth(): Request.Builder {
        val token = config.webSyncToken ?: return this
        header("x-api-key", token)
        header("Authorization", "Bearer $token")
        return this
    }

    private inline fun <reified T : Any> toJson(obj: T): String =
        moshi.adapter(T::class.java).toJson(obj)

    suspend fun syncPush(payload: Map<String, Any?>): Boolean = withContext(Dispatchers.IO) {
        try {
            val mapType = Types.newParameterizedType(Map::class.java, String::class.java, Any::class.java)
            val body = moshi.adapter<Map<String, Any?>>(mapType).toJson(payload)
                .toRequestBody(JSON)
            val req = Request.Builder()
                .url("$BASE_URL/api/sync")
                .post(body)
                .applyAuth()
                .build()
            http.newCall(req).execute().use { it.isSuccessful }
        } catch (e: Exception) {
            Log.w(TAG, "syncPush failed", e)
            false
        }
    }

    /**
     * Ask the partner to approve a protected action. Returns the approval id
     * (to poll) or null on failure. The user keeps the current state (action
     * not applied) until the partner either approves or denies.
     */
    suspend fun requestApproval(action: String, reason: String): String? =
        withContext(Dispatchers.IO) {
            try {
                val payload = mapOf(
                    "action" to action,
                    "reason" to reason,
                    "source" to "android",
                )
                val mapType = Types.newParameterizedType(Map::class.java, String::class.java, Any::class.java)
                val body = moshi.adapter<Map<String, Any?>>(mapType)
                    .toJson(payload).toRequestBody(JSON)
                val req = Request.Builder()
                    .url("$BASE_URL/api/approval/request")
                    .post(body)
                    .applyAuth()
                    .build()
                http.newCall(req).execute().use { resp ->
                    if (!resp.isSuccessful) return@use null
                    val respMapType = Types.newParameterizedType(
                        Map::class.java, String::class.java, String::class.java)
                    val map = moshi.adapter<Map<String, String>>(respMapType)
                        .fromJson(resp.body?.string() ?: "")
                    map?.get("id")
                }
            } catch (e: Exception) {
                Log.w(TAG, "requestApproval failed", e)
                null
            }
        }

    suspend fun pollApproval(id: String): ApprovalState = withContext(Dispatchers.IO) {
        try {
            val req = Request.Builder()
                .url("$BASE_URL/api/approval/$id")
                .applyAuth()
                .build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@use ApprovalState.PENDING
                val mapType = Types.newParameterizedType(
                    Map::class.java, String::class.java, String::class.java)
                val map = moshi.adapter<Map<String, String>>(mapType)
                    .fromJson(resp.body?.string() ?: "")
                when (map?.get("status")) {
                    "approved" -> ApprovalState.APPROVED
                    "denied" -> ApprovalState.DENIED
                    else -> ApprovalState.PENDING
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "pollApproval failed", e)
            ApprovalState.PENDING
        }
    }

    /**
     * Send an alert to the accountability partner via the webapp.
     * @param type Notification type for preference filtering:
     *   "block_alert", "app_install", "device_admin", "uninstall" etc.
     *   Mandatory types (app_install, uninstall, device_admin) are always
     *   delivered regardless of the partner's notification preferences.
     */
    suspend fun sendAlert(
        subject: String,
        body: String,
        type: String? = null,
    ): Boolean = withContext(Dispatchers.IO) {
        try {
            val payload = mutableMapOf<String, Any?>(
                "subject" to subject,
                "body" to body,
                "source" to "android",
                "user_email" to (config.userEmail ?: ""),
                "partner_email" to (config.partnerEmail ?: ""),
            )
            if (type != null) payload["type"] = type
            val mapType = Types.newParameterizedType(Map::class.java, String::class.java, Any::class.java)
            val jsonBody = moshi.adapter<Map<String, Any?>>(mapType)
                .toJson(payload).toRequestBody(JSON)
            val req = Request.Builder()
                .url("$BASE_URL/api/alert")
                .post(jsonBody)
                .applyAuth()
                .build()
            http.newCall(req).execute().use { it.isSuccessful }
        } catch (e: Exception) {
            Log.w(TAG, "sendAlert failed", e)
            false
        }
    }

    /**
     * Authenticate via email + password to get a device API key.
     * Calls POST /api/auth/device-link. On success, stores the API key,
     * user email, and partner email in config. Returns (ok, message).
     */
    suspend fun deviceLink(
        email: String,
        password: String,
        deviceName: String,
    ): Pair<Boolean, String> = withContext(Dispatchers.IO) {
        try {
            val payload = mapOf(
                "email" to email,
                "password" to password,
                "deviceName" to deviceName,
                "platform" to "android",
            )
            val mapType = Types.newParameterizedType(
                Map::class.java, String::class.java, Any::class.java)
            val body = moshi.adapter<Map<String, Any?>>(mapType)
                .toJson(payload).toRequestBody(JSON)
            val req = Request.Builder()
                .url("$BASE_URL/api/auth/device-link")
                .post(body)
                .build()
            http.newCall(req).execute().use { resp ->
                val respBody = resp.body?.string() ?: ""
                if (!resp.isSuccessful) {
                    // Try to extract error message
                    val errMap = try {
                        moshi.adapter(Map::class.java).fromJson(respBody) as? Map<*, *>
                    } catch (_: Exception) { null }
                    val errMsg = errMap?.get("error") as? String ?: "HTTP ${resp.code}"
                    return@use Pair(false, errMsg)
                }
                val map = moshi.adapter(Map::class.java).fromJson(respBody) as? Map<*, *>
                    ?: return@use Pair(false, "Empty response")
                val apiKey = map["apiKey"] as? String
                    ?: return@use Pair(false, "No API key in response")
                // Store credentials
                config.webSyncToken = apiKey
                config.v2StoppedByUser = false
                (map["userEmail"] as? String)?.let { config.userEmail = it }
                (map["partnerEmail"] as? String)?.let { config.partnerEmail = it }
                Pair(true, "Connected as ${map["userEmail"] ?: email}")
            }
        } catch (e: Exception) {
            Log.w(TAG, "deviceLink failed", e)
            Pair(false, "Connection error: ${e.message}")
        }
    }

    /**
     * Create a new Temperance account via POST /api/auth/register.
     * Sends a 6-digit verification code to [email].
     * Returns Triple(ok, userId, message).
     */
    suspend fun registerAccount(
        email: String,
        password: String,
    ): Triple<Boolean, Int?, String> = withContext(Dispatchers.IO) {
        try {
            val payload = mapOf(
                "email" to email.trim(),
                "password" to password,
                "role" to "user",
            )
            val mapType = Types.newParameterizedType(Map::class.java, String::class.java, Any::class.java)
            val body = moshi.adapter<Map<String, Any?>>(mapType)
                .toJson(payload).toRequestBody(JSON)
            val req = Request.Builder()
                .url("$BASE_URL/api/auth/register")
                .post(body)
                .build()
            http.newCall(req).execute().use { resp ->
                val respBody = resp.body?.string() ?: ""
                val map = try {
                    moshi.adapter(Map::class.java).fromJson(respBody) as? Map<*, *>
                } catch (_: Exception) { null }
                if (!resp.isSuccessful) {
                    val errMsg = map?.get("error") as? String ?: "HTTP ${resp.code}"
                    return@use Triple(false, null, errMsg)
                }
                val userId = (map?.get("userId") as? Number)?.toInt()
                Triple(true, userId, "Verification code sent to ${email.trim()}")
            }
        } catch (e: Exception) {
            Log.w(TAG, "registerAccount failed", e)
            Triple(false, null, "Connection error: ${e.message}")
        }
    }

    /**
     * Verify a newly created account with the 6-digit email code via POST /api/auth/verify.
     */
    suspend fun verifyEmail(
        userId: Int,
        code: String,
    ): Pair<Boolean, String> = withContext(Dispatchers.IO) {
        try {
            val payload = mapOf(
                "userId" to userId,
                "code" to code.trim(),
            )
            val mapType = Types.newParameterizedType(Map::class.java, String::class.java, Any::class.java)
            val body = moshi.adapter<Map<String, Any?>>(mapType)
                .toJson(payload).toRequestBody(JSON)
            val req = Request.Builder()
                .url("$BASE_URL/api/auth/verify")
                .post(body)
                .build()
            http.newCall(req).execute().use { resp ->
                val respBody = resp.body?.string() ?: ""
                if (!resp.isSuccessful) {
                    val errMap = try {
                        moshi.adapter(Map::class.java).fromJson(respBody) as? Map<*, *>
                    } catch (_: Exception) { null }
                    val errMsg = errMap?.get("error") as? String ?: "HTTP ${resp.code}"
                    return@use Pair(false, errMsg)
                }
                Pair(true, "Email verified!")
            }
        } catch (e: Exception) {
            Log.w(TAG, "verifyEmail failed", e)
            Pair(false, "Connection error: ${e.message}")
        }
    }

    /**
     * Resend the 6-digit email verification code via PUT /api/auth/verify.
     */
    suspend fun resendVerificationCode(userId: Int): Pair<Boolean, String> = withContext(Dispatchers.IO) {
        try {
            val payload = mapOf("userId" to userId)
            val mapType = Types.newParameterizedType(Map::class.java, String::class.java, Any::class.java)
            val body = moshi.adapter<Map<String, Any?>>(mapType)
                .toJson(payload).toRequestBody(JSON)
            val req = Request.Builder()
                .url("$BASE_URL/api/auth/verify")
                .put(body)
                .build()
            http.newCall(req).execute().use { resp ->
                val respBody = resp.body?.string() ?: ""
                if (!resp.isSuccessful) {
                    val errMap = try {
                        moshi.adapter(Map::class.java).fromJson(respBody) as? Map<*, *>
                    } catch (_: Exception) { null }
                    val errMsg = errMap?.get("error") as? String ?: "HTTP ${resp.code}"
                    return@use Pair(false, errMsg)
                }
                Pair(true, "A new verification code was sent.")
            }
        } catch (e: Exception) {
            Log.w(TAG, "resendVerificationCode failed", e)
            Pair(false, "Connection error: ${e.message}")
        }
    }

    fun isLinked(): Boolean = !config.webSyncToken.isNullOrBlank()

    fun unlinkAccount() {
        config.webSyncToken = null
        config.partnerEmail = null
        config.v2StoppedByUser = false
    }

    // ── Temperance v2 Daily Logging & Audit Endpoints ────────────────────────

    var cachedExemptPackages: Set<String>
        get() = config.v2ExemptPackages
        private set(value) { config.v2ExemptPackages = value }

    var piiScrubbingEnabled: Boolean
        get() = config.v2PiiScrubbingEnabled
        private set(value) { config.v2PiiScrubbingEnabled = value }

    var personalRedactionTerms: List<String>
        get() = config.v2PersonalRedactionTerms
        private set(value) { config.v2PersonalRedactionTerms = value }

    var isStoppedByUser: Boolean
        get() = config.v2StoppedByUser
        set(value) { config.v2StoppedByUser = value }

    suspend fun ingestV2Events(
        events: List<Map<String, Any?>>,
        clientVersion: String = BuildConfig.VERSION_NAME,
    ): Boolean = withContext(Dispatchers.IO) {
        if (config.webSyncToken.isNullOrBlank()) return@withContext false
        try {
            val payload = mapOf(
                "platform" to "android",
                "client_version" to clientVersion,
                "events" to events,
            )
            val mapType = Types.newParameterizedType(Map::class.java, String::class.java, Any::class.java)
            val body = moshi.adapter<Map<String, Any?>>(mapType)
                .toJson(payload).toRequestBody(JSON)
            val req = Request.Builder()
                .url("$BASE_URL/api/v2/ingest")
                .post(body)
                .applyAuth()
                .build()
            http.newCall(req).execute().use { resp ->
                if (resp.isSuccessful) {
                    val respText = resp.body?.string() ?: ""
                    try {
                        val map = moshi.adapter(Map::class.java).fromJson(respText) as? Map<*, *>
                        val exemptList = map?.get("exempt_apps") as? List<*>
                        if (exemptList != null) {
                            cachedExemptPackages = exemptList.mapNotNull { item ->
                                (item as? Map<*, *>)?.get("app_identifier")?.toString()?.trim()?.lowercase()
                            }.filter { it.isNotBlank() }.toSet()
                        }
                        (map?.get("pii_scrubbing_enabled") as? Boolean)?.let {
                            piiScrubbingEnabled = it
                        }
                        (map?.get("personal_redaction_terms") as? List<*>)?.let { terms ->
                            personalRedactionTerms = terms.mapNotNull { it?.toString()?.trim() }
                                .filter { it.length >= 3 }
                        }
                    } catch (_: Exception) {}
                }
                resp.isSuccessful
            }
        } catch (e: Exception) {
            Log.w(TAG, "ingestV2Events failed", e)
            false
        }
    }

    data class RemoteAppExemption(
        val id: Int,
        val appIdentifier: String,
        val displayName: String,
        val platform: String,
        val reason: String,
        val highRisk: Boolean,
    )

    suspend fun fetchExemptApps(): Pair<Boolean, List<RemoteAppExemption>> = withContext(Dispatchers.IO) {
        if (config.webSyncToken.isNullOrBlank()) {
            return@withContext Pair(false, emptyList())
        }
        try {
            val req = Request.Builder()
                .url("$BASE_URL/api/v2/exemptions")
                .get()
                .applyAuth()
                .build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@use Pair(false, emptyList())
                val text = resp.body?.string() ?: ""
                val map = moshi.adapter(Map::class.java).fromJson(text) as? Map<*, *>
                val rawList = map?.get("exemptions") as? List<*> ?: emptyList<Any>()
                val parsed = rawList.mapNotNull { entry ->
                    val m = entry as? Map<*, *> ?: return@mapNotNull null
                    val id = (m["id"] as? Number)?.toInt() ?: return@mapNotNull null
                    val ident = m["app_identifier"]?.toString()?.trim() ?: return@mapNotNull null
                    RemoteAppExemption(
                        id = id,
                        appIdentifier = ident,
                        displayName = m["display_name"]?.toString()?.trim()?.ifBlank { ident } ?: ident,
                        platform = m["platform"]?.toString() ?: "all",
                        reason = m["reason"]?.toString() ?: "",
                        highRisk = m["high_risk"] == true,
                    )
                }
                cachedExemptPackages = parsed.map { it.appIdentifier.lowercase() }.toSet()
                Pair(true, parsed)
            }
        } catch (e: Exception) {
            Log.w(TAG, "fetchExemptApps failed", e)
            Pair(false, emptyList())
        }
    }

    suspend fun removeAppExemption(exemptionId: Int): Pair<Boolean, String> = withContext(Dispatchers.IO) {
        if (config.webSyncToken.isNullOrBlank()) {
            return@withContext Pair(false, "Device not linked yet")
        }
        try {
            val req = Request.Builder()
                .url("$BASE_URL/api/v2/exemptions?id=$exemptionId")
                .delete()
                .applyAuth()
                .build()
            http.newCall(req).execute().use { resp ->
                val text = resp.body?.string() ?: ""
                if (resp.isSuccessful) {
                    fetchExemptApps()
                    Pair(true, "Exemption removed — partner notified")
                } else {
                    Pair(false, "HTTP ${resp.code}: $text")
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "removeAppExemption failed", e)
            Pair(false, e.message ?: "Failed to remove exemption")
        }
    }

    suspend fun addAppExemption(
        packageName: String,
        displayName: String = packageName,
        reason: String = "",
    ): Pair<Boolean, String> = withContext(Dispatchers.IO) {
        if (config.webSyncToken.isNullOrBlank()) {
            return@withContext Pair(false, "Device not linked yet")
        }
        try {
            val payload = mapOf(
                "app_identifier" to packageName.trim(),
                "display_name" to displayName.trim().ifBlank { packageName.trim() },
                "platform" to "android",
                "reason" to reason.trim(),
            )
            val mapType = Types.newParameterizedType(Map::class.java, String::class.java, Any::class.java)
            val body = moshi.adapter<Map<String, Any?>>(mapType)
                .toJson(payload).toRequestBody(JSON)
            val req = Request.Builder()
                .url("$BASE_URL/api/v2/exemptions")
                .post(body)
                .applyAuth()
                .build()
            http.newCall(req).execute().use { resp ->
                val text = resp.body?.string() ?: ""
                if (resp.isSuccessful) {
                    cachedExemptPackages = cachedExemptPackages + packageName.trim().lowercase()
                    Pair(true, "Exempted & partner notified")
                } else {
                    Pair(false, "HTTP ${resp.code}: $text")
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "addAppExemption failed", e)
            Pair(false, e.message ?: "Failed to add exemption")
        }
    }

    suspend fun reportLoggingState(
        action: String,
        reason: String = "",
    ): Boolean = withContext(Dispatchers.IO) {
        if (config.webSyncToken.isNullOrBlank()) return@withContext false
        try {
            val payload = mapOf("action" to action, "reason" to reason)
            val mapType = Types.newParameterizedType(Map::class.java, String::class.java, Any::class.java)
            val body = moshi.adapter<Map<String, Any?>>(mapType)
                .toJson(payload).toRequestBody(JSON)
            val req = Request.Builder()
                .url("$BASE_URL/api/v2/logging-state")
                .post(body)
                .applyAuth()
                .build()
            http.newCall(req).execute().use { it.isSuccessful }
        } catch (e: Exception) {
            Log.w(TAG, "reportLoggingState($action) failed", e)
            false
        }
    }

    suspend fun uploadOnboardingAudit(
        inventory: Map<String, Any?>,
    ): Pair<Boolean, String> = withContext(Dispatchers.IO) {
        if (config.webSyncToken.isNullOrBlank()) {
            return@withContext Pair(false, "Device not linked yet")
        }
        try {
            val payload = mapOf("platform" to "android", "inventory" to inventory)
            val mapType = Types.newParameterizedType(Map::class.java, String::class.java, Any::class.java)
            val body = moshi.adapter<Map<String, Any?>>(mapType)
                .toJson(payload).toRequestBody(JSON)
            val req = Request.Builder()
                .url("$BASE_URL/api/v2/audit")
                .post(body)
                .applyAuth()
                .build()
            http.newCall(req).execute().use { resp ->
                val text = resp.body?.string() ?: ""
                if (resp.isSuccessful) Pair(true, text) else Pair(false, "HTTP ${resp.code}: $text")
            }
        } catch (e: Exception) {
            Log.w(TAG, "uploadOnboardingAudit failed", e)
            Pair(false, e.message ?: "Audit upload failed")
        }
    }

    enum class ApprovalState { PENDING, APPROVED, DENIED }

    companion object {
        private const val TAG = "WebSyncClient"
        private const val BASE_URL = "https://temperance-app.vercel.app"
        private val JSON = "application/json; charset=utf-8".toMediaType()
    }
}
