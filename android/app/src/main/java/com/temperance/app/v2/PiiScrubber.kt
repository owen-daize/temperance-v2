package com.temperance.app.v2

import java.net.URI

/**
 * Temperance v2 — On-Device Privacy & PII Redaction Scrubber (Android).
 *
 * Strips emails, phone numbers, SSNs, Luhn-valid payment cards, API tokens,
 * street addresses, and optional user-defined personal privacy terms from
 * titles, URLs, and OCR/accessibility text snippets before syncing.
 * Never redacts app package names or domains (anti-circumvention guard).
 */
object PiiScrubber {

    private val SECRET_RE = Regex(
        """\b(sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|tmpr_[A-Za-z0-9_-]{16,}|eyJ[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{10,})\b"""
    )
    private val BEARER_RE = Regex("""\bBearer\s+[A-Za-z0-9._-]{16,}""", RegexOption.IGNORE_CASE)
    private val EMAIL_RE = Regex("""\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b""")
    private val SSN_RE = Regex("""\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b""")
    private val CARD_RE = Regex("""\b(?:\d[ -]*?){13,19}\b""")
    private val PHONE_RE = Regex("""(?:\+?1[-.\s]?)?\(?\b[2-9]\d{2}\)?[-.\s]\d{3}[-.\s]\d{4}\b""")
    private val ADDRESS_RE = Regex(
        """\b\d{1,6}\s+(?:[NSEW]\.?\s+)?[A-Za-z0-9.'-]{2,24}(?:\s+[A-Za-z0-9.'-]{2,20}){0,2}\s+(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Blvd|Boulevard|Ct|Court|Way|Pl|Place|Cir|Circle|Pkwy|Parkway|Ter|Terrace)\b\.?(?:\s*,?\s*(?:Apt|Suite|Ste|Unit|#)\s*[A-Za-z0-9-]+)?""",
        RegexOption.IGNORE_CASE
    )

    private val SENSITIVE_DOMAINS = listOf(
        "chase.com", "bankofamerica.com", "wellsfargo.com", "capitalone.com",
        "paypal.com", "venmo.com", "bitwarden.com", "1password.com", "lastpass.com",
        "mail.google.com", "outlook.live.com", "outlook.office.com", "mail.proton.me",
        "mychart", "patientportal", "turbotax.intuit.com", "hrblock.com", "irs.gov",
    )

    private val KEEP_QUERY_KEYS = setOf("q", "query", "search_query", "search", "p", "s", "k", "v")
    private val STRIP_QUERY_RE = Regex(
        """^(token|access_token|auth|api_?key|key|secret|session|sid|email|user|username|phone|ssn|password|code|state|sig|utm_.*|fbclid|gclid)$""",
        RegexOption.IGNORE_CASE
    )

    fun isSensitiveDomain(domain: String?): Boolean {
        val d = domain?.lowercase() ?: return false
        return SENSITIVE_DOMAINS.any { d.contains(it) }
    }

    fun scrubText(
        raw: String?,
        personalTerms: List<String> = emptyList(),
        enabled: Boolean = true,
    ): String? {
        if (raw.isNullOrBlank()) return raw
        if (!enabled && personalTerms.isEmpty()) return raw

        var out: String = raw
        if (enabled) {
            out = SECRET_RE.replace(out, "[SECRET]")
            out = BEARER_RE.replace(out, "Bearer [SECRET]")
            out = EMAIL_RE.replace(out, "[EMAIL]")
            out = SSN_RE.replace(out, "[SSN]")
            out = CARD_RE.replace(out) { m ->
                val digits = m.value.filter { it.isDigit() }
                if (luhnValid(digits)) "[CARD]" else m.value
            }
            out = PHONE_RE.replace(out, "[PHONE]")
            out = ADDRESS_RE.replace(out, "[ADDRESS]")
        }

        for (term in personalTerms) {
            val t = term.trim()
            if (t.length >= 3) {
                out = Regex(Regex.escape(t), RegexOption.IGNORE_CASE).replace(out, "[PRIVATE]")
            }
        }
        return out
    }

    fun scrubUrl(
        rawUrl: String?,
        personalTerms: List<String> = emptyList(),
        enabled: Boolean = true,
    ): String? {
        if (rawUrl.isNullOrBlank()) return rawUrl
        return try {
            val uri = URI(rawUrl)
            val scheme = uri.scheme ?: return scrubText(rawUrl, personalTerms, enabled)
            val auth = uri.authority ?: return scrubText(rawUrl, personalTerms, enabled)
            val cleanPath = scrubText(uri.path ?: "", personalTerms, enabled) ?: ""
            val cleanQuery = uri.query?.split("&")?.mapNotNull { pair ->
                val parts = pair.split("=", limit = 2)
                val k = parts[0]
                val v = parts.getOrElse(1) { "" }
                if (enabled && STRIP_QUERY_RE.matches(k)) {
                    null
                } else if (k.lowercase() in KEEP_QUERY_KEYS || (v.length <= 48 && !v.contains("@"))) {
                    "$k=${scrubText(v, personalTerms, enabled) ?: ""}"
                } else {
                    null
                }
            }?.joinToString("&")?.takeIf { it.isNotBlank() }
            if (cleanQuery != null) "$scheme://$auth$cleanPath?$cleanQuery" else "$scheme://$auth$cleanPath"
        } catch (_: Exception) {
            scrubText(rawUrl, personalTerms, enabled)
        }
    }

    private fun luhnValid(digits: String): Boolean {
        if (digits.length !in 13..19) return false
        var sum = 0
        var alt = false
        for (i in digits.length - 1 downTo 0) {
            var n = digits[i] - '0'
            if (alt) {
                n *= 2
                if (n > 9) n -= 9
            }
            sum += n
            alt = !alt
        }
        return sum % 10 == 0
    }
}
