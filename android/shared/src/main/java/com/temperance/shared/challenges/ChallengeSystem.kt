package com.temperance.shared.challenges

import com.temperance.shared.data.ConfigRepository
import kotlin.random.Random

/**
 * Port of challenge_system.py on desktop. Handles the four simplest
 * challenge types (math, password, custom-phrase, timer); story and
 * AI-gatekeeper challenges are intentionally deferred — they need the
 * story corpus and the AI provider to be wired in a two-way dialog,
 * which is a larger port than tonight's scope.
 *
 * All user-facing UI lives in ChallengeActivity (a transparent activity
 * that renders the active challenge's Compose dialog). This file
 * contains only pure logic — easy to unit-test, no Android imports.
 */

/** Which challenge types are currently enabled. */
data class ChallengeConfig(
    val masterEnabled: Boolean,
    val mathEnabled: Boolean,
    val mathDifficulty: String,       // "easy" | "medium" | "hard"
    val mathCount: Int,
    val passwordEnabled: Boolean,
    val storedPassword: String?,
    val customPhraseEnabled: Boolean,
    val customPhrase: String?,
    val timerEnabled: Boolean,
    val timerMinutes: Int,
) {
    companion object {
        fun fromConfig(c: ConfigRepository): ChallengeConfig = ChallengeConfig(
            masterEnabled = c.getBoolean(KEY_MASTER, false),
            mathEnabled = c.getBoolean(KEY_MATH_ON, true),
            mathDifficulty = c.getString(KEY_MATH_DIFF, "medium") ?: "medium",
            mathCount = c.getString(KEY_MATH_COUNT, "3")?.toIntOrNull() ?: 3,
            passwordEnabled = c.getBoolean(KEY_PW_ON, false),
            storedPassword = c.getString(KEY_PW_VALUE, null),
            customPhraseEnabled = c.getBoolean(KEY_PHRASE_ON, false),
            customPhrase = c.getString(KEY_PHRASE_VALUE, null),
            timerEnabled = c.getBoolean(KEY_TIMER_ON, false),
            timerMinutes = c.getString(KEY_TIMER_MIN, "2")?.toIntOrNull() ?: 2,
        )

        const val KEY_MASTER = "chal_master"
        const val KEY_MATH_ON = "chal_math_on"
        const val KEY_MATH_DIFF = "chal_math_difficulty"
        const val KEY_MATH_COUNT = "chal_math_count"
        const val KEY_PW_ON = "chal_pw_on"
        const val KEY_PW_VALUE = "chal_pw_value"
        const val KEY_PHRASE_ON = "chal_phrase_on"
        const val KEY_PHRASE_VALUE = "chal_phrase_value"
        const val KEY_TIMER_ON = "chal_timer_on"
        const val KEY_TIMER_MIN = "chal_timer_min"
    }
}

/** The individual challenge steps a user has to pass in sequence. */
sealed class ChallengeStep {
    data class Math(val problem: String, val answer: Double) : ChallengeStep()
    data class Password(val expected: String) : ChallengeStep()
    data class CustomPhrase(val phrase: String) : ChallengeStep()
    data class Timer(val minutes: Int) : ChallengeStep()
}

/**
 * Build the sequence of challenge steps that match the user's config.
 * Math generates `count` problems in a row at the selected difficulty.
 */
fun buildChallengeSteps(cfg: ChallengeConfig): List<ChallengeStep> {
    if (!cfg.masterEnabled) return emptyList()
    val steps = mutableListOf<ChallengeStep>()
    if (cfg.mathEnabled) {
        repeat(cfg.mathCount.coerceIn(1, 20)) {
            val (problem, answer) = generateMathProblem(cfg.mathDifficulty)
            steps.add(ChallengeStep.Math(problem, answer))
        }
    }
    if (cfg.passwordEnabled && !cfg.storedPassword.isNullOrBlank()) {
        steps.add(ChallengeStep.Password(cfg.storedPassword))
    }
    if (cfg.customPhraseEnabled && !cfg.customPhrase.isNullOrBlank()) {
        steps.add(ChallengeStep.CustomPhrase(cfg.customPhrase))
    }
    if (cfg.timerEnabled) {
        steps.add(ChallengeStep.Timer(cfg.timerMinutes.coerceIn(1, 120)))
    }
    return steps
}

/**
 * Math problem generator. Same three difficulty tiers as desktop
 * (_generate_math_problem in challenge_system.py):
 *
 *   easy   — two-digit add/sub
 *   medium — two-digit multiply, three-digit add/sub
 *   hard   — three-digit multiply, division with integer result
 */
fun generateMathProblem(difficulty: String, rng: Random = Random.Default): Pair<String, Double> {
    return when (difficulty) {
        "easy" -> {
            val a = rng.nextInt(10, 100)
            val b = rng.nextInt(10, 100)
            if (rng.nextBoolean()) "$a + $b" to (a + b).toDouble()
            else "$a - $b" to (a - b).toDouble()
        }
        "hard" -> {
            when (rng.nextInt(3)) {
                0 -> {
                    val a = rng.nextInt(100, 1000)
                    val b = rng.nextInt(10, 100)
                    "$a * $b" to (a * b).toDouble()
                }
                1 -> {
                    val b = rng.nextInt(3, 25)
                    val q = rng.nextInt(10, 100)
                    val a = b * q
                    "$a / $b" to q.toDouble()
                }
                else -> {
                    val a = rng.nextInt(100, 1000)
                    val b = rng.nextInt(100, 1000)
                    "$a + $b" to (a + b).toDouble()
                }
            }
        }
        else /* medium */ -> {
            when (rng.nextInt(3)) {
                0 -> {
                    val a = rng.nextInt(10, 100)
                    val b = rng.nextInt(10, 100)
                    "$a * $b" to (a * b).toDouble()
                }
                1 -> {
                    val a = rng.nextInt(100, 1000)
                    val b = rng.nextInt(100, 1000)
                    "$a + $b" to (a + b).toDouble()
                }
                else -> {
                    val a = rng.nextInt(100, 1000)
                    val b = rng.nextInt(100, 1000)
                    "$a - $b" to (a - b).toDouble()
                }
            }
        }
    }
}

/** Generate a random alphanumeric challenge password (24 chars). */
fun generateChallengePassword(rng: Random = Random.Default): String {
    val alphabet = ('A'..'Z') + ('a'..'z') + ('0'..'9')
    return (1..24).map { alphabet.random(rng) }.joinToString("")
}
