package com.temperance.app.ui.util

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
import com.temperance.app.TemperanceApplication
import com.temperance.app.challenges.ChallengeActivity
import com.temperance.app.data.WebSyncClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Composable that manages the verification flow for protected actions.
 *
 * Verification gates:
 *   - Challenge layer on → must pass challenges first
 *   - Partner mode (moderate/strict) → must get partner approval
 *   - Strict mode → partner approval for ALL settings changes
 *   - Both challenge + partner → challenges first, then partner approval
 *   - Unsafe with no challenge layer → no verification
 *   - Challenge layer on but nothing configured and no partner → no verification
 */
data class VerificationGate(
    val requestVerification: (action: String, onApproved: () -> Unit) -> Unit,
    val Dialogs: @Composable () -> Unit,
)

@Composable
fun rememberVerificationGate(): VerificationGate {
    val context = LocalContext.current
    val app = TemperanceApplication.instance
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
            // Challenge passed — check if we also need partner approval
            if (app.config.isPartnerMode() && app.config.hasPartner()) {
                showPartnerDialog = true
                scope.launch(Dispatchers.IO) {
                    requestPartnerApproval(app, pendingAction) { approved ->
                        if (approved) {
                            pendingCallback?.invoke()
                        }
                        showPartnerDialog = false
                        pendingAction = null
                        pendingCallback = null
                        approvalStatus = null
                    }
                }
            } else {
                // Challenges alone suffice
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
        val needsChallenge = app.config.challengeLayerEnabled &&
            app.config.getBoolean("chal_master", false)
        val needsPartner = app.config.isPartnerMode() && app.config.hasPartner()

        when {
            !needsChallenge && !needsPartner -> {
                // No gating active — allow freely
                onApproved()
            }
            needsChallenge -> {
                // Launch challenges first (partner check happens after if needed)
                pendingAction = action
                pendingCallback = onApproved
                challengeLauncher.launch(ChallengeActivity.intent(context, action))
            }
            needsPartner -> {
                // Partner approval only (no challenges)
                pendingAction = action
                pendingCallback = onApproved
                showPartnerDialog = true
                scope.launch(Dispatchers.IO) {
                    requestPartnerApproval(app, action) { approved ->
                        if (approved) {
                            pendingCallback?.invoke()
                        }
                        showPartnerDialog = false
                        pendingAction = null
                        pendingCallback = null
                        approvalStatus = null
                    }
                }
            }
            else -> onApproved()
        }
    }

    // Track approval status for the dialog from the partner approval coroutine
    val updateStatus: (String?) -> Unit = { approvalStatus = it }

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

private suspend fun requestPartnerApproval(
    app: TemperanceApplication,
    action: String?,
    onResult: suspend (Boolean) -> Unit,
) {
    val client = WebSyncClient(app.config)
    val id = client.requestApproval(
        action = action ?: "protected_action",
        reason = "Android: ${action ?: "action"}"
    )
    if (id == null) {
        onResult(false)
        return
    }
    // Poll for approval (up to 5 minutes)
    for (i in 0 until 60) {
        delay(5000)
        when (client.pollApproval(id)) {
            WebSyncClient.ApprovalState.APPROVED -> {
                kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Main) {
                    onResult(true)
                }
                return
            }
            WebSyncClient.ApprovalState.DENIED -> {
                onResult(false)
                return
            }
            WebSyncClient.ApprovalState.PENDING -> { /* keep polling */ }
        }
    }
    onResult(false)
}
