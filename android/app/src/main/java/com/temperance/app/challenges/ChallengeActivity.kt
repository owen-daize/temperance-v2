package com.temperance.app.challenges

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.temperance.app.TemperanceApplication
import com.temperance.app.ui.theme.TemperanceTheme
import kotlinx.coroutines.delay

/**
 * Full-screen activity for running the configured challenge sequence.
 * Launched via [start] from any component that needs to gate a sensitive
 * action (e.g. BlockingScreen switching to Unsafe, uninstall flow).
 *
 * The activity returns RESULT_OK on pass, RESULT_CANCELED on failure/abort.
 * Callers typically check the returned result in an
 * ActivityResultContracts.StartActivityForResult launcher.
 *
 * Design intentionally mirrors desktop _ChallengeDialog:
 *   - one modal at a time, stepped through in order
 *   - cancel is always allowed (returns FAIL)
 *   - passing all steps returns PASS
 */
class ChallengeActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = application as TemperanceApplication
        val cfg = ChallengeConfig.fromConfig(app.config)
        val steps = buildChallengeSteps(cfg)
        val action = intent.getStringExtra(EXTRA_ACTION) ?: "continue"
        val dismissOverlay = intent.getBooleanExtra(EXTRA_DISMISS_OVERLAY, false)

        if (steps.isEmpty()) {
            // Master off or nothing enabled → let it through.
            if (dismissOverlay) {
                com.temperance.app.service.BlockOverlayManager.dismiss(this)
                com.temperance.app.service.TemperanceAccessibilityService.current?.performHome()
            }
            setResult(Activity.RESULT_OK); finish(); return
        }

        setContent {
            TemperanceTheme {
                ChallengeRunner(
                    action = action,
                    steps = steps,
                    onPass = {
                        if (dismissOverlay) {
                            com.temperance.app.service.BlockOverlayManager.dismiss(
                                this@ChallengeActivity,
                            )
                            com.temperance.app.service.TemperanceAccessibilityService
                                .current?.performHome()
                        }
                        setResult(Activity.RESULT_OK); finish()
                    },
                    onCancel = { setResult(Activity.RESULT_CANCELED); finish() },
                )
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                // Block back press - user must complete or use cancel button
            }
        })
    }

    companion object {
        private const val EXTRA_ACTION = "action"
        private const val EXTRA_DISMISS_OVERLAY = "dismiss_overlay"

        /** Launch from an activity that expects to await a result. */
        fun intent(context: Context, action: String): Intent =
            Intent(context, ChallengeActivity::class.java)
                .putExtra(EXTRA_ACTION, action)

        /** Fire-and-forget launch; the user completes and control returns here. */
        fun start(context: Context, action: String) {
            context.startActivity(intent(context, action)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }

        /** Launch to dismiss the block overlay after passing challenges. */
        fun startForOverlayDismiss(context: Context) {
            context.startActivity(
                Intent(context, ChallengeActivity::class.java)
                    .putExtra(EXTRA_ACTION, "dismiss_block")
                    .putExtra(EXTRA_DISMISS_OVERLAY, true)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
        }
    }
}

@Composable
private fun ChallengeRunner(
    action: String,
    steps: List<ChallengeStep>,
    onPass: () -> Unit,
    onCancel: () -> Unit,
) {
    var index by remember { mutableIntStateOf(0) }
    Box(Modifier.fillMaxSize().padding(16.dp), contentAlignment = Alignment.Center) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(20.dp)) {
                Text(
                    "Authorize: $action",
                    style = MaterialTheme.typography.headlineMedium,
                    color = MaterialTheme.colorScheme.primary,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    "Challenge ${index + 1} of ${steps.size}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(16.dp))

                val step = steps[index]
                val advance: () -> Unit = {
                    if (index + 1 >= steps.size) onPass()
                    else index = index + 1
                }
                when (step) {
                    is ChallengeStep.Math          -> MathStep(step, advance, onCancel)
                    is ChallengeStep.Password      -> PasswordStep(step, advance, onCancel)
                    is ChallengeStep.CustomPhrase  -> PhraseStep(step, advance, onCancel)
                    is ChallengeStep.Timer         -> TimerStep(step, advance, onCancel)
                }
            }
        }
    }
}

@Composable
private fun MathStep(step: ChallengeStep.Math, onPass: () -> Unit, onCancel: () -> Unit) {
    var answer by remember { mutableStateOf("") }
    var wrong by remember { mutableStateOf(false) }
    Text("Solve:", style = MaterialTheme.typography.bodyMedium)
    Text(step.problem, style = MaterialTheme.typography.headlineMedium)
    Spacer(Modifier.height(12.dp))
    OutlinedTextField(
        value = answer,
        onValueChange = { answer = it.filter { c -> c.isDigit() || c == '-' } ; wrong = false },
        label = { Text("Your answer") },
        isError = wrong,
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
    )
    if (wrong) Text("Not correct — try again",
        color = MaterialTheme.colorScheme.error,
        style = MaterialTheme.typography.bodySmall)
    Spacer(Modifier.height(12.dp))
    ActionRow(
        onSubmit = {
            val v = answer.toDoubleOrNull()
            if (v != null && kotlin.math.abs(v - step.answer) < 0.01) onPass()
            else wrong = true
        },
        onCancel = onCancel,
    )
}

@Composable
private fun PasswordStep(step: ChallengeStep.Password, onPass: () -> Unit, onCancel: () -> Unit) {
    var entered by remember { mutableStateOf("") }
    var wrong by remember { mutableStateOf(false) }
    Text("Enter your stored challenge password. It was generated when you enabled this " +
        "challenge — it should be written down somewhere you'll only look when you " +
        "actually need it.",
        style = MaterialTheme.typography.bodyMedium)
    Spacer(Modifier.height(12.dp))
    OutlinedTextField(
        value = entered,
        onValueChange = { entered = it; wrong = false },
        label = { Text("Password") },
        isError = wrong,
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
    )
    if (wrong) Text("Doesn't match",
        color = MaterialTheme.colorScheme.error,
        style = MaterialTheme.typography.bodySmall)
    Spacer(Modifier.height(12.dp))
    ActionRow(
        onSubmit = { if (entered == step.expected) onPass() else wrong = true },
        onCancel = onCancel,
    )
}

@Composable
private fun PhraseStep(step: ChallengeStep.CustomPhrase, onPass: () -> Unit, onCancel: () -> Unit) {
    var typed by remember { mutableStateOf("") }
    Text("Type the phrase below exactly as shown:",
        style = MaterialTheme.typography.bodyMedium)
    Spacer(Modifier.height(8.dp))
    Text(step.phrase,
        style = MaterialTheme.typography.titleLarge,
        color = MaterialTheme.colorScheme.primary)
    Spacer(Modifier.height(12.dp))
    OutlinedTextField(
        value = typed,
        onValueChange = { typed = it },
        label = { Text("Type here") },
        modifier = Modifier.fillMaxWidth(),
    )
    Spacer(Modifier.height(12.dp))
    ActionRow(
        onSubmit = { if (typed.trim() == step.phrase.trim()) onPass() else { /* keep trying */ } },
        onCancel = onCancel,
        submitEnabled = typed.trim() == step.phrase.trim(),
    )
}

@Composable
private fun TimerStep(step: ChallengeStep.Timer, onPass: () -> Unit, onCancel: () -> Unit) {
    var secondsLeft by remember { mutableIntStateOf(step.minutes * 60) }
    LaunchedEffect(step.minutes) {
        while (secondsLeft > 0) {
            delay(1000)
            secondsLeft -= 1
        }
        onPass()
    }
    val mm = secondsLeft / 60
    val ss = secondsLeft % 60
    Text("Wait out the timer. This intentional delay is the friction — " +
        "don't just sit staring at the screen.",
        style = MaterialTheme.typography.bodyMedium)
    Spacer(Modifier.height(16.dp))
    Text(String.format("%02d:%02d", mm, ss),
        style = MaterialTheme.typography.displayLarge,
        color = MaterialTheme.colorScheme.primary)
    Spacer(Modifier.height(16.dp))
    TextButton(onClick = onCancel) { Text("Cancel") }
}

@Composable
private fun ActionRow(onSubmit: () -> Unit, onCancel: () -> Unit, submitEnabled: Boolean = true) {
    androidx.compose.foundation.layout.Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.End,
    ) {
        TextButton(onClick = onCancel) { Text("Cancel") }
        Spacer(Modifier.width(8.dp))
        Button(onClick = onSubmit, enabled = submitEnabled) { Text("Submit") }
    }
}
