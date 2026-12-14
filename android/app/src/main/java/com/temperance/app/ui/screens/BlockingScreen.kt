package com.temperance.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.temperance.app.TemperanceApplication
import com.temperance.app.data.BlocklistEntry
import com.temperance.app.data.BlocklistKeywords
import com.temperance.app.ui.components.BadgeKind
import com.temperance.app.ui.components.Section
import com.temperance.app.ui.components.SectionBadge
import com.temperance.app.ui.util.rememberVerificationGate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * Blocking tab — challenge layer toggle, accountability-level picker,
 * and full blocking configuration.
 *
 * Gating rules:
 *   - Strict mode + partner: ALL settings changes require partner approval
 *   - Challenge layer on + gating active: WEAKENING changes require challenges
 *   - Both: challenges first, then partner approval
 *   - No gating: changes are free
 *
 * Sections:
 *   0. Challenge layer toggle
 *   1. Accountability level (strict/moderate/unsafe)
 *   2. Hard-block categories
 *   3. Hard-block social media
 *   4. Custom blocked domains
 *   5. Custom blocked keywords
 *   6. Whitelist (domains)
 *   7. SmartWatch AI severity
 *   8. SmartWatch keyword lists
 *   9. Block duration picker
 *  10. Search monitoring level
 *  11. Fuzzy URL matching toggle
 */
@Composable
fun BlockingScreen(
    app: TemperanceApplication,
    onChallengeLayerChanged: (Boolean) -> Unit = {},
) {
    var level by remember { mutableStateOf(app.config.accountabilityLevel) }
    var challengeLayerOn by remember { mutableStateOf(app.config.challengeLayerEnabled) }
    var showPartnerRequired by remember { mutableStateOf(false) }
    var showPartnerRequiredForEmail by remember { mutableStateOf(false) }
    var showChallengeEnabledInfo by remember { mutableStateOf(false) }
    var showUnsafeWarn by remember { mutableStateOf(false) }
    val gate = rememberVerificationGate()

    val levelOrder = mapOf("unsafe" to 0, "moderate" to 1, "strict" to 2)
    val isStrict = app.config.isStrictMode() && app.config.hasPartner()
    val gatingActive = app.config.isGatingActive()

    /**
     * Gate a settings change. In strict mode all changes go through
     * verification. Otherwise only weakening changes are gated (when
     * the challenge layer or partner mode makes gating active).
     */
    val gated: (String, Boolean, () -> Unit) -> Unit = { action, isWeakening, onApproved ->
        when {
            isStrict -> gate.requestVerification(action, onApproved)
            isWeakening && gatingActive -> gate.requestVerification(action, onApproved)
            else -> onApproved()
        }
    }

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        // ── 0. Challenge layer ──────────────────────────────────
        Section(
            title = "Challenge layer",
            description = "When on, block overlays require challenges to dismiss and " +
                "weakening any protection setting requires challenges first. " +
                "Turning this off also requires challenges.",
            badge = if (challengeLayerOn) SectionBadge("ON", BadgeKind.Active)
                    else SectionBadge("OFF", BadgeKind.Off),
        ) {
            Row(
                Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    "Challenge layer",
                    style = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier.weight(1f),
                )
                Switch(
                    checked = challengeLayerOn,
                    onCheckedChange = { on ->
                        if (on) {
                            // Turning ON is always allowed
                            app.config.challengeLayerEnabled = true
                            challengeLayerOn = true
                            onChallengeLayerChanged(true)
                            showChallengeEnabledInfo = true
                        } else {
                            // Turning OFF requires challenges (if gating active)
                            if (app.config.isGatingActive()) {
                                gate.requestVerification("disable_challenge_layer") {
                                    app.config.challengeLayerEnabled = false
                                    challengeLayerOn = false
                                    onChallengeLayerChanged(false)
                                }
                            } else {
                                app.config.challengeLayerEnabled = false
                                challengeLayerOn = false
                                onChallengeLayerChanged(false)
                            }
                        }
                    },
                )
            }
        }

        // ── 1. Accountability level ─────────────────────────────
        Section(
            title = "Accountability level",
            description = "Strict and moderate require an accountability partner. " +
                "Strict locks ALL settings behind partner approval. " +
                "Moderate sends partner alerts when content is flagged. " +
                "Unsafe runs the blocker with no partner involvement.\n" +
                "Lowering protection requires verification.",
            badge = when (level) {
                "unsafe" -> SectionBadge("ACTIVE", BadgeKind.Locked)
                else -> SectionBadge(level.uppercase(), BadgeKind.Active)
            },
        ) {
            val levels = listOf("strict", "moderate", "unsafe")
            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                levels.forEach { l ->
                    FilterChip(
                        selected = level == l,
                        onClick = {
                            // Require partner for moderate/strict
                            if (l in setOf("moderate", "strict") && !app.config.hasPartner()) {
                                showPartnerRequired = true
                                return@FilterChip
                            }
                            val currentOrd = levelOrder[app.config.accountabilityLevel] ?: 0
                            val targetOrd = levelOrder[l] ?: 0
                            val isLowering = targetOrd < currentOrd

                            if (l == "unsafe" && app.config.accountabilityLevel != "unsafe") {
                                showUnsafeWarn = true
                            } else if (isLowering) {
                                gated("lower_level_to_$l", true) {
                                    level = l
                                    app.config.accountabilityLevel = l
                                }
                            } else if (isStrict) {
                                // Strict gates ALL changes
                                gated("change_level_to_$l", false) {
                                    level = l
                                    app.config.accountabilityLevel = l
                                }
                            } else {
                                level = l
                                app.config.accountabilityLevel = l
                            }
                        },
                        label = { Text(l.replaceFirstChar { it.titlecase() }) },
                        modifier = Modifier.weight(1f, fill = false),
                    )
                }
            }
        }

        // ── 2. Hard-block categories ────────────────────────────
        HardBlockCategoriesSection(app, gated)

        // ── 3. Hard-block social media ──────────────────────────
        SocialMediaBlockSection(app, gated)

        // ── 4. Custom blocked domains ───────────────────────────
        CustomBlocklistSection(app, gated, kind = "domain",
            title = "Custom blocked domains",
            description = "Domains listed here are hard-blocked — the accessibility service " +
                "blocks them instantly with no AI call.",
            placeholder = "e.g. example.com")

        // ── 5. Custom blocked keywords ──────────────────────────
        CustomBlocklistSection(app, gated, kind = "keyword",
            title = "Custom blocked keywords",
            description = "Keywords here trigger hard-blocking when found in visible text or URLs.",
            placeholder = "e.g. badword")

        // ── 6. Whitelist domains ────────────────────────────────
        CustomBlocklistSection(app, gated, kind = "whitelist",
            title = "Whitelisted domains",
            description = "Domains here skip all classification — AI and keyword checks " +
                "are bypassed entirely.",
            placeholder = "e.g. example.com",
            addIsWeakening = true) // adding to whitelist = weakening protection

        // ── 7. SmartWatch severity ──────────────────────────────
        SmartWatchSeveritySection(app, gated)

        // ── 8. SmartWatch keyword lists ─────────────────────────
        SmartWatchKeywordListsSection(app, gated)

        // ── 9. Block duration ───────────────────────────────────
        BlockDurationSection(app, gated)

        // ── 10. Search monitoring ───────────────────────────────
        SearchMonitorSection(app, gated) { showPartnerRequiredForEmail = true }

        // ── 11. Fuzzy matching ──────────────────────────────────
        FuzzyMatchSection(app, gated)
    }

    // ── Dialogs ─────────────────────────────────────────────────
    gate.Dialogs()

    if (showChallengeEnabledInfo) {
        AlertDialog(
            onDismissRequest = { showChallengeEnabledInfo = false },
            title = { Text("Challenge Layer Enabled") },
            text = {
                Text(
                    "Challenge layer is now active. Configure your challenges in the " +
                        "Challenges tab.\n\n" +
                        "With challenge layer on:\n" +
                        "\u2022 Block overlays require challenges to dismiss\n" +
                        "\u2022 Weakening any protection setting requires challenges\n" +
                        "\u2022 Turning off the challenge layer itself requires challenges",
                )
            },
            confirmButton = {
                TextButton(onClick = { showChallengeEnabledInfo = false }) {
                    Text("Got it")
                }
            },
        )
    }

    if (showPartnerRequired) {
        AlertDialog(
            onDismissRequest = { showPartnerRequired = false },
            title = { Text("Partner Required") },
            text = {
                Text(
                    "Moderate and strict accountability levels require an " +
                        "accountability partner. Set up your partner in " +
                        "Settings \u2192 Account & sync first.",
                )
            },
            confirmButton = {
                TextButton(onClick = { showPartnerRequired = false }) { Text("OK") }
            },
        )
    }

    if (showPartnerRequiredForEmail) {
        AlertDialog(
            onDismissRequest = { showPartnerRequiredForEmail = false },
            title = { Text("Partner Required") },
            text = {
                Text(
                    "Email-based search monitoring sends reports to your " +
                        "accountability partner. Set up your partner in " +
                        "Settings \u2192 Account & sync first.",
                )
            },
            confirmButton = {
                TextButton(onClick = { showPartnerRequiredForEmail = false }) { Text("OK") }
            },
        )
    }

    if (showUnsafeWarn) {
        AlertDialog(
            onDismissRequest = { showUnsafeWarn = false },
            title = { Text("Switch to Unsafe?") },
            text = {
                Text(
                    "Unsafe mode keeps content monitoring active but disables " +
                        "partner alerts and approval requirements. Your partner " +
                        "will be notified of this change.",
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    showUnsafeWarn = false
                    gated("lower_level_to_unsafe", true) {
                        level = "unsafe"
                        app.config.accountabilityLevel = "unsafe"
                    }
                }) { Text("Yes, switch") }
            },
            dismissButton = {
                TextButton(onClick = { showUnsafeWarn = false }) { Text("Cancel") }
            },
        )
    }
}

// ─────────────────────────────────────────────────────────────────
//  Section composables
// ─────────────────────────────────────────────────────────────────

@Composable
private fun HardBlockCategoriesSection(
    app: TemperanceApplication,
    gated: (String, Boolean, () -> Unit) -> Unit,
) {
    var enabled by remember { mutableStateOf(app.config.enabledCategorySet()) }

    Section(
        title = "Hard-block categories",
        description = "URLs matching blocklists for enabled categories are blocked " +
            "instantly — no AI call needed. Uses community-maintained URL lists " +
            "(StevenBlack, blocklistproject, nextdns). Adult is always on.",
    ) {
        val categories = listOf("adult", "piracy", "gambling", "drugs")
        val labels = mapOf(
            "adult" to "Adult",
            "piracy" to "Piracy",
            "gambling" to "Gambling",
            "drugs" to "Drugs",
        )
        categories.forEach { id ->
            val isAdult = id == "adult"
            val isOn = id in enabled
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        labels[id] ?: id.replaceFirstChar { it.titlecase() },
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    Text(
                        if (isAdult) "URL blocklist \u2014 Always on"
                        else "URL blocklist",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Switch(
                    checked = isOn,
                    onCheckedChange = { on ->
                        if (isAdult) return@Switch
                        val isWeakening = !on
                        gated("toggle_category_$id", isWeakening) {
                            val new = enabled.toMutableSet()
                            if (on) new.add(id) else new.remove(id)
                            enabled = new
                            app.config.enabledCategories = new.joinToString(",")
                        }
                    },
                    enabled = !isAdult,
                )
            }
        }
    }
}

@Composable
private fun SocialMediaBlockSection(
    app: TemperanceApplication,
    gated: (String, Boolean, () -> Unit) -> Unit,
) {
    var blocked by remember { mutableStateOf(app.config.blockedSocialMediaSet()) }

    Section(
        title = "Hard-block social media",
        description = "Block specific social media platforms by app and domain. " +
            "Blocked platforms are instantly blocked with no AI call.",
    ) {
        BlocklistKeywords.SOCIAL_MEDIA_SITES.forEach { platform ->
            val isOn = platform.id in blocked
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(platform.label, style = MaterialTheme.typography.bodyMedium)
                    Text(
                        platform.domains.joinToString(", "),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                    )
                }
                Switch(
                    checked = isOn,
                    onCheckedChange = { on ->
                        val isWeakening = !on
                        gated("toggle_social_${platform.id}", isWeakening) {
                            val new = blocked.toMutableSet()
                            if (on) new.add(platform.id) else new.remove(platform.id)
                            blocked = new
                            app.config.blockedSocialMedia = new.joinToString(",")
                        }
                    },
                )
            }
        }
    }
}

@Composable
private fun CustomBlocklistSection(
    app: TemperanceApplication,
    gated: (String, Boolean, () -> Unit) -> Unit,
    kind: String,
    title: String,
    description: String,
    placeholder: String,
    addIsWeakening: Boolean = false,
) {
    val entries by app.database.blocklistDao().entriesOfKind(kind)
        .collectAsStateWithLifecycle(initialValue = emptyList())
    var input by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()

    Section(title = title, description = description) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.fillMaxWidth(),
        ) {
            OutlinedTextField(
                value = input,
                onValueChange = { input = it },
                label = { Text(placeholder) },
                singleLine = true,
                modifier = Modifier.weight(1f),
            )
            Spacer(Modifier.width(8.dp))
            IconButton(onClick = {
                val trimmed = input.trim().lowercase()
                if (trimmed.isNotBlank()) {
                    gated("add_${kind}_entry", addIsWeakening) {
                        scope.launch(Dispatchers.IO) {
                            app.database.blocklistDao().insert(
                                BlocklistEntry(
                                    kind = kind,
                                    value = trimmed,
                                    source = "user",
                                ),
                            )
                        }
                        input = ""
                    }
                }
            }) {
                Icon(Icons.Default.Add, contentDescription = "Add")
            }
        }

        if (entries.isEmpty()) {
            Spacer(Modifier.height(4.dp))
            Text(
                "No entries yet.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            Spacer(Modifier.height(8.dp))
            entries.forEach { entry ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .padding(vertical = 2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        entry.value,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.weight(1f),
                    )
                    IconButton(onClick = {
                        val removeIsWeakening = !addIsWeakening
                        gated("remove_${kind}_entry", removeIsWeakening) {
                            scope.launch(Dispatchers.IO) {
                                app.database.blocklistDao().delete(entry.id)
                            }
                        }
                    }) {
                        Icon(
                            Icons.Default.Delete,
                            contentDescription = "Remove",
                            tint = MaterialTheme.colorScheme.error,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SmartWatchSeveritySection(
    app: TemperanceApplication,
    gated: (String, Boolean, () -> Unit) -> Unit,
) {
    var severity by remember { mutableStateOf(app.config.smartwatchSeverity) }
    val severityOrder = mapOf("low" to 0, "moderate" to 1, "strict" to 2)

    Section(
        title = "SmartWatch AI severity",
        description = "Controls how aggressively the AI classifies content. " +
            "Strict forces all keyword lists on and blocks anything beyond G/PG.",
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("low" to "Low", "moderate" to "Moderate", "strict" to "Strict").forEach { (id, label) ->
                FilterChip(
                    selected = severity == id,
                    onClick = {
                        val currentOrd = severityOrder[severity] ?: 0
                        val targetOrd = severityOrder[id] ?: 0
                        val isWeakening = targetOrd < currentOrd
                        gated("change_severity_to_$id", isWeakening) {
                            severity = id
                            app.config.smartwatchSeverity = id
                        }
                    },
                    label = { Text(label) },
                )
            }
        }
        Spacer(Modifier.height(4.dp))
        Text(
            when (severity) {
                "strict" -> "Maximum protection. Blocks profanity, all restricted topics, " +
                    "any non-G/PG content. All keyword lists forced on."
                "moderate" -> "Blocks any content covering enabled categories, including " +
                    "educational and news articles about them."
                else -> "Only blocks clearly explicit content. Educational articles about " +
                    "restricted topics are allowed."
            },
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun SmartWatchKeywordListsSection(
    app: TemperanceApplication,
    gated: (String, Boolean, () -> Unit) -> Unit,
) {
    var enabledLists by remember { mutableStateOf(app.config.smartwatchKeywordListSet()) }
    val isStrict = app.config.smartwatchSeverity == "strict"

    Section(
        title = "SmartWatch keyword lists",
        description = "When a keyword from an enabled list appears in visible text or a URL, " +
            "the AI is invoked to classify the content. Keywords trigger analysis \u2014 " +
            "they don't block on their own." +
            if (isStrict) " All lists are forced on in Strict mode." else "",
    ) {
        BlocklistKeywords.SMARTWATCH_KEYWORD_LISTS.forEach { (id, keywords) ->
            val isAdult = id == "adult"
            val isOn = id in enabledLists
            val isLocked = isAdult || isStrict
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        BlocklistKeywords.SW_LABELS[id] ?: id.replaceFirstChar { it.titlecase() },
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    Text(
                        buildString {
                            append("${keywords.size} keywords")
                            if (isAdult) append(" \u2014 Always on")
                            else if (isStrict) append(" \u2014 Forced on (Strict)")
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Switch(
                    checked = isOn || isLocked,
                    onCheckedChange = { on ->
                        if (isLocked) return@Switch
                        val isWeakening = !on
                        gated("toggle_keyword_list_$id", isWeakening) {
                            val new = enabledLists.toMutableSet()
                            if (on) new.add(id) else new.remove(id)
                            enabledLists = new
                            app.config.smartwatchKeywordLists = new.joinToString(",")
                        }
                    },
                    enabled = !isLocked,
                )
            }
        }
    }
}

@Composable
private fun BlockDurationSection(
    app: TemperanceApplication,
    gated: (String, Boolean, () -> Unit) -> Unit,
) {
    var duration by remember { mutableStateOf(app.config.blockDurationSec) }
    val options = listOf(10 to "10s", 30 to "30s", 60 to "1m", 300 to "5m",
        900 to "15m", 1800 to "30m", 3600 to "1h")

    Section(
        title = "Block duration",
        description = "How long the block overlay locks the screen before the user can dismiss it.",
    ) {
        Row(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            options.forEach { (sec, label) ->
                FilterChip(
                    selected = duration == sec,
                    onClick = {
                        val isWeakening = sec < duration
                        gated("change_block_duration", isWeakening) {
                            duration = sec
                            app.config.blockDurationSec = sec
                        }
                    },
                    label = { Text(label, style = MaterialTheme.typography.labelSmall) },
                )
            }
        }
    }
}

@Composable
private fun SearchMonitorSection(
    app: TemperanceApplication,
    gated: (String, Boolean, () -> Unit) -> Unit,
    onPartnerRequired: () -> Unit,
) {
    var level by remember { mutableStateOf(app.config.searchMonitorLevel) }
    val monitorOrder = mapOf("off" to 0, "email" to 1, "block" to 2)

    Section(
        title = "Search monitoring",
        description = "How Temperance handles flagged search queries.",
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("off" to "Off", "email" to "Email", "block" to "Block").forEach { (id, label) ->
                FilterChip(
                    selected = level == id,
                    onClick = {
                        // Email monitoring requires partner
                        if (id == "email" && !app.config.hasPartner()) {
                            onPartnerRequired()
                            return@FilterChip
                        }
                        val currentOrd = monitorOrder[level] ?: 0
                        val targetOrd = monitorOrder[id] ?: 0
                        val isWeakening = targetOrd < currentOrd
                        gated("change_search_monitor_to_$id", isWeakening) {
                            level = id
                            app.config.searchMonitorLevel = id
                        }
                    },
                    label = { Text(label) },
                )
            }
        }
        Spacer(Modifier.height(4.dp))
        Text(
            when (level) {
                "block" -> "Flagged search queries are blocked and the screen is overlaid."
                "email" -> "Flagged search queries are reported to your partner via email."
                else -> "Search queries are not specially monitored."
            },
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun FuzzyMatchSection(
    app: TemperanceApplication,
    gated: (String, Boolean, () -> Unit) -> Unit,
) {
    var enabled by remember { mutableStateOf(app.config.fuzzyBlockingEnabled) }

    Section(
        title = "Fuzzy URL matching",
        description = "Catches domain-hopping (e.g. blocked-site.co when blocked-site.com " +
            "is on your blocklist). The AI confirms before blocking to prevent " +
            "false positives.",
    ) {
        Row(
            Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Enable fuzzy matching", modifier = Modifier.weight(1f))
            Switch(
                checked = enabled,
                onCheckedChange = { on ->
                    val isWeakening = !on
                    gated("toggle_fuzzy_matching", isWeakening) {
                        enabled = on
                        app.config.fuzzyBlockingEnabled = on
                    }
                },
            )
        }
    }
}
