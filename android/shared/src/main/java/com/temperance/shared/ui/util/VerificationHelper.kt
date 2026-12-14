package com.temperance.shared.ui.util

import android.app.Activity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import com.temperance.shared.SharedApp
import com.temperance.shared.challenges.ChallengeActivity
import com.temperance.shared.data.WebSyncClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Composable that manages the verification flow for protected actions.
 *
 * Verification is required to LOWER the accountability level or disable
 * protected features:
 *   - locked level: must pass challenge sequence
 *   - moderate/strict level: must get partner approval (optionally after challenges)
 *   - unsafe level: no verification needed (raising level is always free)
 *
 * Usage:
 * ```
 * val (requestVerification, VerificationDialogs) = rememberVerificationGate()
 * VerificationDialogs()
 * requestVerification("lower_level") { /* approved callback */ }
 * ```
 */
data class VerificationGate(
    val requestVerification: (action: String, onApproved: () -> Unit) -> Unit,
    val Dialogs: @Composable () -> Unit,
)

@Composable
fun rememberVerificationGate(): VerificationGate {
    val context = LocalContext.current
    val app = SharedApp
    val scope = rememberCoroutineScope()

    var pendingAction by remember { mutableStateOf<String?>(null) }
    var pendingCallback by remember { mutableStateOf<(() -> Unit)?>(null) }
    var approvalStatus by remember { mutableStateOf<String?>(null) }
    var showPartnerDialog by remember { mutableStateOf(false) }

    // Challenge result launcher
    val challengeLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            // Challenge passed
            val level = app.config.accountabilityLevel
            if (level in setOf("moderate", "strict")) {
                // Still need partner approval after challenges
                showPartnerDialog = true
                scope.launch(Dispatchers.IO) {
                    approvalStatus = "Requesting partner approval..."
                    val client = WebSyncClient(app.config)
                    val id = client.requestApproval(
                        action = pendingAction ?: "protected_action",
                        reason = "Android: ${pendingAction ?: "action"}"
                    )
                    if (id == null) {
                        approvalStatus = "Failed to send request. Partner may not be configured."
                        return@launch
                    }
                    // Poll for approval
                    approvalStatus = "Waiting for partner..."
                    for (i in 0 until 60) { // Poll for up to 5 minutes
                        delay(5000)
                        when (client.pollApproval(id)) {
                            WebSyncClient.ApprovalState.APPROVED -> {
                                approvalStatus = "Approved!"
                                kotlinx.coroutines.withContext(Dispatchers.Main) {
                                    pendingCallback?.invoke()
                                    showPartnerDialog = false
                                    pendingAction = null
                                    pendingCallback = null
                                    approvalStatus = null
                                }
                                return@launch
                            }
                            WebSyncClient.ApprovalState.DENIED -> {
                                approvalStatus = "Denied by partner."
                                return@launch
                            }
                            WebSyncClient.ApprovalState.PENDING -> { /* keep polling */ }
                        }
                    }
                    approvalStatus = "Request timed out."
                }
            } else {
                // locked mode: challenges alone suffice
                pendingCallback?.invoke()
                pendingAction = null
                pendingCallback = null
            }
        } else {
            // Challenge failed or cancelled
            pendingAction = null
            pendingCallback = null
        }
    }

    val requestVerification: (String, () -> Unit) -> Unit = { action, onApproved ->
        val level = app.config.accountabilityLevel
        when {
            level == "unsafe" -> {
                // No verification needed for unsafe level
                onApproved()
            }
            level == "locked" || app.config.isChallengeLayerEnabled() -> {
                // Launch challenges first
                pendingAction = action
                pendingCallback = onApproved
                challengeLauncher.launch(ChallengeActivity.intent(context, action))
            }
            level in setOf("moderate", "strict") -> {
                // Partner approval only (no challenges)
                pendingAction = action
                pendingCallback = onApproved
                showPartnerDialog = true
                scope.launch(Dispatchers.IO) {
                    approvalStatus = "Requesting partner approval..."
                    val client = WebSyncClient(app.config)
                    val id = client.requestApproval(action, "Android: $action")
                    if (id == null) {
                        approvalStatus = "Failed. Partner may not be configured."
                        return@launch
                    }
                    approvalStatus = "Waiting for partner..."
                    for (i in 0 until 60) {
                        delay(5000)
                        when (client.pollApproval(id)) {
                            WebSyncClient.ApprovalState.APPROVED -> {
                                approvalStatus = "Approved!"
                                kotlinx.coroutines.withContext(Dispatchers.Main) {
                                    pendingCallback?.invoke()
                                    showPartnerDialog = false
                                    pendingAction = null
                                    pendingCallback = null
                                    approvalStatus = null
                                }
                                return@launch
                            }
                            WebSyncClient.ApprovalState.DENIED -> {
                                approvalStatus = "Denied by partner."
                                return@launch
                            }
                            WebSyncClient.ApprovalState.PENDING -> {}
                        }
                    }
                    approvalStatus = "Request timed out."
                }
            }
            else -> onApproved()
        }
    }

    val dialogs: @Composable () -> Unit = {
        if (showPartnerDialog) {
            AlertDialog(
                onDismissRequest = {
                    showPartnerDialog = false
                    pendingAction = null
                    pendingCallback = null
                    approvalStatus = null
                },
                title = { Text("Partner Approval Required") },
                text = {
                    Text(approvalStatus ?: "Sending request to your accountability partner...")
                },
                confirmButton = {
                    if (approvalStatus?.startsWith("Denied") == true ||
                        approvalStatus?.startsWith("Failed") == true ||
                        approvalStatus?.startsWith("Request timed") == true
                    ) {
                        TextButton(onClick = {
                            showPartnerDialog = false
                            pendingAction = null
                            pendingCallback = null
                            approvalStatus = null
                        }) { Text("OK") }
                    }
                },
                dismissButton = {
                    if (approvalStatus?.startsWith("Waiting") == true) {
                        TextButton(onClick = {
                            showPartnerDialog = false
                            pendingAction = null
                            pendingCallback = null
                            approvalStatus = null
                        }) { Text("Cancel") }
                    }
                },
            )
        }
    }

    return VerificationGate(requestVerification, dialogs)
}
