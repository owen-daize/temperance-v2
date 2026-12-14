package com.temperance.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.temperance.app.TemperanceApplication
import com.temperance.app.challenges.ChallengeConfig
import com.temperance.app.ui.components.Section

/**
 * Challenge configuration screen — visible in the bottom nav when the
 * challenge layer is enabled. Lets the user configure which challenge
 * types are active and their difficulty/parameters.
 */
@Composable
fun ChallengesScreen(app: TemperanceApplication) {
    var masterOn by remember {
        mutableStateOf(app.config.getBoolean(ChallengeConfig.KEY_MASTER, false))
    }
    var mathOn by remember {
        mutableStateOf(app.config.getBoolean(ChallengeConfig.KEY_MATH_ON, true))
    }
    var mathDiff by remember {
        mutableStateOf(app.config.getString(ChallengeConfig.KEY_MATH_DIFF, "medium") ?: "medium")
    }
    var mathCount by remember {
        mutableIntStateOf(
            app.config.getString(ChallengeConfig.KEY_MATH_COUNT, "3")?.toIntOrNull() ?: 3
        )
    }
    var pwOn by remember {
        mutableStateOf(app.config.getBoolean(ChallengeConfig.KEY_PW_ON, false))
    }
    var pwValue by remember {
        mutableStateOf(app.config.getString(ChallengeConfig.KEY_PW_VALUE, null) ?: "")
    }
    var phraseOn by remember {
        mutableStateOf(app.config.getBoolean(ChallengeConfig.KEY_PHRASE_ON, false))
    }
    var phraseValue by remember {
        mutableStateOf(app.config.getString(ChallengeConfig.KEY_PHRASE_VALUE, null) ?: "")
    }
    var timerOn by remember {
        mutableStateOf(app.config.getBoolean(ChallengeConfig.KEY_TIMER_ON, false))
    }
    var timerMin by remember {
        mutableIntStateOf(
            app.config.getString(ChallengeConfig.KEY_TIMER_MIN, "2")?.toIntOrNull() ?: 2
        )
    }

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        // ── Master toggle ──────────────────────────────────────
        Section(
            title = "Challenge system",
            description = "When enabled, challenges must be completed before the block " +
                "overlay can be dismissed and before protected settings can be changed. " +
                "Configure at least one challenge type below.",
        ) {
            Row(
                Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    "Enable challenges",
                    modifier = Modifier.weight(1f),
                    style = MaterialTheme.typography.bodyLarge,
                )
                Switch(
                    checked = masterOn,
                    onCheckedChange = { on ->
                        masterOn = on
                        app.config.putBoolean(ChallengeConfig.KEY_MASTER, on)
                    },
                )
            }
            if (!masterOn) {
                Text(
                    "No challenges active. Turn this on and configure at least one " +
                        "challenge type to gate settings changes and block dismissals.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        if (masterOn) {
            // ── Math challenges ────────────────────────────────
            Section(
                title = "Math challenges",
                description = "Solve arithmetic problems. Higher difficulty uses larger " +
                    "numbers and more operations.",
            ) {
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Enabled", modifier = Modifier.weight(1f))
                    Switch(
                        checked = mathOn,
                        onCheckedChange = { on ->
                            mathOn = on
                            app.config.putBoolean(ChallengeConfig.KEY_MATH_ON, on)
                        },
                    )
                }
                if (mathOn) {
                    Spacer(Modifier.height(8.dp))
                    Text("Difficulty:", style = MaterialTheme.typography.labelLarge)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(
                            "easy" to "Easy",
                            "medium" to "Medium",
                            "hard" to "Hard",
                        ).forEach { (id, label) ->
                            FilterChip(
                                selected = mathDiff == id,
                                onClick = {
                                    mathDiff = id
                                    app.config.putString(ChallengeConfig.KEY_MATH_DIFF, id)
                                },
                                label = { Text(label) },
                            )
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    Text("Number of problems:", style = MaterialTheme.typography.labelLarge)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(1, 3, 5, 10).forEach { n ->
                            FilterChip(
                                selected = mathCount == n,
                                onClick = {
                                    mathCount = n
                                    app.config.putString(
                                        ChallengeConfig.KEY_MATH_COUNT,
                                        n.toString(),
                                    )
                                },
                                label = { Text(n.toString()) },
                            )
                        }
                    }
                }
            }

            // ── Password challenge ─────────────────────────────
            Section(
                title = "Password challenge",
                description = "Require a password to proceed. Set something long that " +
                    "you won't easily type in a moment of weakness.",
            ) {
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Enabled", modifier = Modifier.weight(1f))
                    Switch(
                        checked = pwOn,
                        onCheckedChange = { on ->
                            pwOn = on
                            app.config.putBoolean(ChallengeConfig.KEY_PW_ON, on)
                        },
                    )
                }
                if (pwOn) {
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = pwValue,
                        onValueChange = {
                            pwValue = it
                            app.config.putString(ChallengeConfig.KEY_PW_VALUE, it)
                        },
                        label = { Text("Challenge password") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (pwValue.isBlank()) {
                        Text(
                            "Set a password above. The challenge won't activate without one.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.error,
                        )
                    }
                }
            }

            // ── Custom phrase ──────────────────────────────────
            Section(
                title = "Custom phrase",
                description = "Type a custom phrase exactly to proceed. Use a long " +
                    "sentence or paragraph for maximum friction.",
            ) {
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Enabled", modifier = Modifier.weight(1f))
                    Switch(
                        checked = phraseOn,
                        onCheckedChange = { on ->
                            phraseOn = on
                            app.config.putBoolean(ChallengeConfig.KEY_PHRASE_ON, on)
                        },
                    )
                }
                if (phraseOn) {
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = phraseValue,
                        onValueChange = {
                            phraseValue = it
                            app.config.putString(ChallengeConfig.KEY_PHRASE_VALUE, it)
                        },
                        label = { Text("Phrase to type") },
                        modifier = Modifier.fillMaxWidth(),
                        minLines = 2,
                    )
                    if (phraseValue.isBlank()) {
                        Text(
                            "Set a phrase above. The challenge won't activate without one.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.error,
                        )
                    }
                }
            }

            // ── Wait timer ─────────────────────────────────────
            Section(
                title = "Wait timer",
                description = "Forces a mandatory waiting period before proceeding. " +
                    "Adds friction by making you wait.",
            ) {
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Enabled", modifier = Modifier.weight(1f))
                    Switch(
                        checked = timerOn,
                        onCheckedChange = { on ->
                            timerOn = on
                            app.config.putBoolean(ChallengeConfig.KEY_TIMER_ON, on)
                        },
                    )
                }
                if (timerOn) {
                    Spacer(Modifier.height(8.dp))
                    Text("Wait time:", style = MaterialTheme.typography.labelLarge)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(
                            1 to "1m",
                            2 to "2m",
                            5 to "5m",
                            10 to "10m",
                            30 to "30m",
                        ).forEach { (min, label) ->
                            FilterChip(
                                selected = timerMin == min,
                                onClick = {
                                    timerMin = min
                                    app.config.putString(
                                        ChallengeConfig.KEY_TIMER_MIN,
                                        min.toString(),
                                    )
                                },
                                label = { Text(label) },
                            )
                        }
                    }
                }
            }
        }
    }
}
