/**
 * Temperance v2 — Layered Privacy & PII Redaction Scrubber.
 *
 * Layer 1 (Always-on default): Deterministic scrubbing of high-confidence personal
 * identifiers (emails, phone numbers, SSNs, Luhn-valid payment cards, API keys/tokens,
 * street addresses, OS user paths, auth URL params, and sensitive-domain snippets)
 * without touching domains, app names, or media/search context needed for review.
 *
 * Layer 2 (Optional user-defined): Personal privacy words (e.g., user's own name,
 * family names, employer, street) scrubbed ONLY inside titles, URL paths/queries,
 * and snippets — NEVER inside `domain` or `app_name` (anti-circumvention guard).
 */

const SENSITIVE_SNIPPET_DOMAIN_PATTERNS = [
  // Banking & payments
  "chase.com",
  "bankofamerica.com",
  "wellsfargo.com",
  "capitalone.com",
  "citi.com",
  "usbank.com",
  "ally.com",
  "paypal.com",
  "venmo.com",
  "fidelity.com",
  "vanguard.com",
  "schwab.com",
  "americanexpress.com",
  // Password managers
  "bitwarden.com",
  "1password.com",
  "lastpass.com",
  "dashlane.com",
  "keepersecurity.com",
  "proton.me/pass",
  // Private webmail bodies
  "mail.google.com",
  "outlook.live.com",
  "outlook.office.com",
  "outlook.office365.com",
  "mail.proton.me",
  "mail.yahoo.com",
  "fastmail.com",
  // Healthcare & medical portals
  "mychart",
  "patientportal",
  "zocdoc.com",
  "myuhc.com",
  "kp.org",
  // Tax, HR & payroll
  "turbotax.intuit.com",
  "hrblock.com",
  "freetaxusa.com",
  "irs.gov",
  "adp.com",
  "myworkday.com",
  "gusto.com",
];

const KEEP_QUERY_PARAMS = new Set([
  "q",
  "query",
  "search_query",
  "search",
  "p",
  "s",
  "k",
  "wd",
  "text",
  "v",
  "t",
]);

const STRIP_QUERY_PARAM_RE =
  /^(token|access_token|refresh_token|id_token|auth|api_?key|key|secret|session|sid|jsessionid|email|mail|user|username|phone|tel|ssn|pass|password|passwd|pwd|code|state|sig|signature|nonce|utm_.*|fbclid|gclid|mc_eid|mc_cid)$/i;

function luhnCheck(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (n < 0 || n > 9) return false;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

export function isSensitiveSnippetDomain(domain: string | null | undefined): boolean {
  if (!domain) return false;
  const d = domain.toLowerCase();
  return SENSITIVE_SNIPPET_DOMAIN_PATTERNS.some((p) => d.includes(p));
}

export function sanitizePersonalTerms(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const cleaned = String(item || "").trim().slice(0, 80);
    if (cleaned.length < 3) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= 15) break;
  }
  return out;
}

export function scrubPiiText(
  input: string | null | undefined,
  personalTerms: string[] = [],
  enabled = true
): string | null {
  if (!input) return null;
  if (!enabled && personalTerms.length === 0) return input;

  let text = input;

  if (enabled) {
    // 1. API keys, bearer tokens, known secret prefixes
    text = text.replace(
      /\b(sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|tmpr_[A-Za-z0-9_-]{16,}|vcp_[A-Za-z0-9_-]{16,}|eyJ[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{10,})\b/g,
      "[SECRET]"
    );
    text = text.replace(/\bBearer\s+[A-Za-z0-9._-]{16,}/gi, "Bearer [SECRET]");

    // 2. Email addresses
    text = text.replace(
      /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
      "[EMAIL]"
    );

    // 3. US SSNs (strictly 3-2-4 dashed format to avoid false hits on timestamps/IDs)
    text = text.replace(/\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g, "[SSN]");

    // 4. Luhn-valid payment card numbers (13-19 digits separated by space or dash)
    text = text.replace(/\b(?:\d[ -]*?){13,19}\b/g, (match) => {
      const digits = match.replace(/\D/g, "");
      return luhnCheck(digits) ? "[CARD]" : match;
    });

    // 5. Phone numbers (US/international structured formats)
    text = text.replace(
      /(?:\+?1[-.\s]?)?\(?\b[2-9]\d{2}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g,
      "[PHONE]"
    );

    // 6. Street addresses (e.g. "1234 Oakwood Ave, Apt 4B")
    text = text.replace(
      /\b\d{1,6}\s+(?:[NSEW]\.?\s+)?[A-Za-z0-9.'-]{2,24}(?:\s+[A-Za-z0-9.'-]{2,20}){0,2}\s+(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Blvd|Boulevard|Ct|Court|Way|Pl|Place|Cir|Circle|Pkwy|Parkway|Ter|Terrace)\b\.?(?:\s*,?\s*(?:Apt|Suite|Ste|Unit|#)\s*[A-Za-z0-9-]+)?/gi,
      "[ADDRESS]"
    );

    // 7. OS usernames inside local file paths
    text = text.replace(/(\/home\/|\/Users\/)([^/\s"'<>]+)/g, "$1[USER]");
    text = text.replace(/([A-Za-z]:\\Users\\)([^\\\s"'<>]+)/g, "$1[USER]");
  }

  // Layer 2: User-defined personal privacy terms (case-insensitive)
  for (const term of personalTerms) {
    if (!term || term.length < 3) continue;
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    text = text.replace(new RegExp(escaped, "gi"), "[PRIVATE]");
  }

  return text;
}

export function scrubPiiUrl(
  rawUrl: string | null | undefined,
  personalTerms: string[] = [],
  enabled = true
): string | null {
  if (!rawUrl) return null;
  if (!enabled && personalTerms.length === 0) return rawUrl;

  try {
    const parsed = new URL(rawUrl);
    if (enabled) {
      // Strip hash fragments (often contain OAuth tokens or personal anchors)
      parsed.hash = "";
      const kept = new URLSearchParams();
      parsed.searchParams.forEach((val, key) => {
        if (STRIP_QUERY_PARAM_RE.test(key)) return;
        if (KEEP_QUERY_PARAMS.has(key.toLowerCase())) {
          kept.set(key, scrubPiiText(val, personalTerms, enabled) || "");
        } else if (val.length <= 48 && !/@/.test(val)) {
          kept.set(key, scrubPiiText(val, personalTerms, enabled) || "");
        }
      });
      const qs = kept.toString();
      const base = `${parsed.origin}${parsed.pathname}${qs ? `?${qs}` : ""}`;
      // Never scrub origin/domain with Layer 2 personal terms — only path + query
      const pathAndQuery = scrubPiiText(
        `${parsed.pathname}${qs ? `?${qs}` : ""}`,
        personalTerms,
        enabled
      );
      return `${parsed.origin}${pathAndQuery || parsed.pathname}`;
    }
    const pathAndQuery = scrubPiiText(
      `${parsed.pathname}${parsed.search}`,
      personalTerms,
      false
    );
    return `${parsed.origin}${pathAndQuery || parsed.pathname}`;
  } catch {
    return scrubPiiText(rawUrl, personalTerms, enabled);
  }
}
