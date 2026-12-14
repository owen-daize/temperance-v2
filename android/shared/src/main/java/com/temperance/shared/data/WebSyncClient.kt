package com.temperance.shared.data

import android.util.Log
import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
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
        appType: String = "temperance",
    ): Pair<Boolean, String> = withContext(Dispatchers.IO) {
        try {
            val payload = mapOf(
                "email" to email,
                "password" to password,
                "deviceName" to deviceName,
                "appType" to appType,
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
     * Request a password reset for the challenge password.
     * Posts to the webapp which will send verification questions
     * to the user's registered email before issuing a new password.
     * Returns true if the request was accepted by the server.
     */
    suspend fun requestPasswordReset(): Boolean = withContext(Dispatchers.IO) {
        try {
            val payload = mapOf(
                "action" to "challenge_password_reset",
                "source" to "android",
                "user_email" to (config.userEmail ?: ""),
            )
            val mapType = Types.newParameterizedType(
                Map::class.java, String::class.java, Any::class.java)
            val body = moshi.adapter<Map<String, Any?>>(mapType)
                .toJson(payload).toRequestBody(JSON)
            val req = Request.Builder()
                .url("$BASE_URL/api/auth/password-reset")
                .post(body)
                .applyAuth()
                .build()
            http.newCall(req).execute().use { resp ->
                if (resp.isSuccessful) {
                    Log.i(TAG, "Password reset request sent")
                    true
                } else {
                    Log.w(TAG, "Password reset request failed: HTTP ${resp.code}")
                    false
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "requestPasswordReset failed", e)
            false
        }
    }

    suspend fun sendPartnerInvite(partnerEmail: String): Pair<Boolean, String> =
        withContext(Dispatchers.IO) {
            try {
                val token = config.webSyncToken
                if (token.isNullOrBlank()) return@withContext Pair(false, "Not connected")
                val payload = mapOf(
                    "apiKey" to token,
                    "email" to partnerEmail,
                )
                val mapType = Types.newParameterizedType(
                    Map::class.java, String::class.java, Any::class.java)
                val body = moshi.adapter<Map<String, Any?>>(mapType)
                    .toJson(payload).toRequestBody(JSON)
                val req = Request.Builder()
                    .url("$BASE_URL/api/partner/invite-device")
                    .post(body)
                    .applyAuth()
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
                    config.partnerEmail = partnerEmail
                    Pair(true, "Invite sent to $partnerEmail")
                }
            } catch (e: Exception) {
                Log.w(TAG, "sendPartnerInvite failed", e)
                Pair(false, "Connection error: ${e.message}")
            }
        }

    enum class ApprovalState { PENDING, APPROVED, DENIED }

    companion object {
        private const val TAG = "WebSyncClient"
        private const val BASE_URL = "https://temperance-app.vercel.app"
        private val JSON = "application/json; charset=utf-8".toMediaType()
    }
}
