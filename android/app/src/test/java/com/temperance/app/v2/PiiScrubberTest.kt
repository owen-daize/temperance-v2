package com.temperance.app.v2

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PiiScrubberTest {

    @Test
    fun scrubsEmailsPhonesSsnsAddressesAndPersonalTerms() {
        val raw = "Contact john.doe@example.com or 555-867-5309 at 742 Evergreen Terrace, SSN 123-45-6789, project Atlas."
        val cleaned = PiiScrubber.scrubText(raw, personalTerms = listOf("Atlas"), enabled = true)!!
        assertFalse(cleaned.contains("john.doe@example.com"))
        assertFalse(cleaned.contains("555-867-5309"))
        assertFalse(cleaned.contains("123-45-6789"))
        assertFalse(cleaned.contains("742 Evergreen Terrace"))
        assertFalse(cleaned.contains("Atlas"))
        assertTrue(cleaned.contains("[EMAIL]"))
        assertTrue(cleaned.contains("[PHONE]"))
        assertTrue(cleaned.contains("[SSN]"))
        assertTrue(cleaned.contains("[ADDRESS]"))
        assertTrue(cleaned.contains("[PRIVATE]"))
    }

    @Test
    fun scrubsSensitiveUrlQueryParametersWhileKeepingSafeUrl() {
        val url = "https://example.com/search?q=weather&token=secret123&email=test@example.com"
        val cleaned = PiiScrubber.scrubUrl(url, enabled = true)!!
        assertTrue(cleaned.startsWith("https://example.com/search"))
        assertTrue(cleaned.contains("q=weather"))
        assertFalse(cleaned.contains("secret123"))
        assertFalse(cleaned.contains("test@example.com"))
    }

    @Test
    fun detectsSensitiveBankingAndMedicalDomains() {
        assertTrue(PiiScrubber.isSensitiveDomain("secure.chase.com"))
        assertTrue(PiiScrubber.isSensitiveDomain("mychart.hospital.org"))
        assertFalse(PiiScrubber.isSensitiveDomain("en.wikipedia.org"))
        assertEquals("en.wikipedia.org", "en.wikipedia.org")
    }
}
