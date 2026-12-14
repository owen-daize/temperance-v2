"""
Temperance v2 — On-Device Privacy & PII Redaction Scrubber (Linux & Windows).

Runs BEFORE events are buffered or uploaded to the server:
  - Layer 1 (default ON): Scrubs emails, phone numbers, SSNs, Luhn-valid card
    numbers, API keys/tokens, street addresses, OS usernames in file paths,
    and sensitive URL query params (preserving search terms like ?q=).
    Also suppresses text snippets on banking, password-manager, webmail,
    medical portal, and tax domains.
  - Layer 2 (optional user list synced from `/api/v2/ingest`): Scrubs user's
    personal identifiers (own name, family, employer, street) ONLY in titles,
    URL paths/queries, and snippets — NEVER in `domain` or `app_name`.
"""

from __future__ import annotations

import re
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

SENSITIVE_SNIPPET_DOMAINS = (
    "chase.com", "bankofamerica.com", "wellsfargo.com", "capitalone.com",
    "citi.com", "usbank.com", "ally.com", "paypal.com", "venmo.com",
    "fidelity.com", "vanguard.com", "schwab.com", "americanexpress.com",
    "bitwarden.com", "1password.com", "lastpass.com", "dashlane.com",
    "keepersecurity.com",
    "mail.google.com", "outlook.live.com", "outlook.office.com",
    "outlook.office365.com", "mail.proton.me", "mail.yahoo.com", "fastmail.com",
    "mychart", "patientportal", "zocdoc.com", "myuhc.com", "kp.org",
    "turbotax.intuit.com", "hrblock.com", "freetaxusa.com", "irs.gov",
    "adp.com", "myworkday.com", "gusto.com",
)

KEEP_QUERY_PARAMS = {"q", "query", "search_query", "search", "p", "s", "k", "wd", "text", "v", "t"}

_STRIP_PARAM_RE = re.compile(
    r"^(token|access_token|refresh_token|id_token|auth|api_?key|key|secret|session|sid|"
    r"jsessionid|email|mail|user|username|phone|tel|ssn|pass|password|passwd|pwd|code|"
    r"state|sig|signature|nonce|utm_.*|fbclid|gclid|mc_eid|mc_cid)$",
    re.IGNORECASE,
)

_SECRET_RE = re.compile(
    r"\b(sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|"
    r"tmpr_[A-Za-z0-9_-]{16,}|vcp_[A-Za-z0-9_-]{16,}|"
    r"eyJ[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{10,})\b"
)
_BEARER_RE = re.compile(r"\bBearer\s+[A-Za-z0-9._-]{16,}", re.IGNORECASE)
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_SSN_RE = re.compile(r"\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b")
_CARD_CANDIDATE_RE = re.compile(r"\b(?:\d[ -]*?){13,19}\b")
_PHONE_RE = re.compile(r"(?:\+?1[-.\s]?)?\(?\b[2-9]\d{2}\)?[-.\s]\d{3}[-.\s]\d{4}\b")
_ADDRESS_RE = re.compile(
    r"\b\d{1,6}\s+(?:[NSEW]\.?\s+)?[A-Za-z0-9.'-]{2,24}(?:\s+[A-Za-z0-9.'-]{2,20}){0,2}\s+"
    r"(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Blvd|Boulevard|Ct|Court|Way|Pl|Place|"
    r"Cir|Circle|Pkwy|Parkway|Ter|Terrace)\b\.?"
    r"(?:\s*,?\s*(?:Apt|Suite|Ste|Unit|#)\s*[A-Za-z0-9-]+)?",
    re.IGNORECASE,
)
_UNIX_USER_RE = re.compile(r"(/home/|/Users/)([^/\s\"'<>]+)")
_WIN_USER_RE = re.compile(r"([A-Za-z]:\\Users\\)([^\\\s\"'<>]+)")


def _luhn_valid(digits: str) -> bool:
    if not (13 <= len(digits) <= 19) or not digits.isdigit():
        return False
    total = 0
    alt = False
    for ch in reversed(digits):
        n = ord(ch) - 48
        if alt:
            n *= 2
            if n > 9:
                n -= 9
        total += n
        alt = not alt
    return total % 10 == 0


def is_sensitive_snippet_domain(domain: str | None) -> bool:
    if not domain:
        return False
    d = domain.lower()
    return any(p in d for p in SENSITIVE_SNIPPET_DOMAINS)


def scrub_text(
    text: str | None,
    personal_terms: list[str] | None = None,
    enabled: bool = True,
) -> str | None:
    if not text:
        return text
    terms = personal_terms or []
    if not enabled and not terms:
        return text

    out = text
    if enabled:
        out = _SECRET_RE.sub("[SECRET]", out)
        out = _BEARER_RE.sub("Bearer [SECRET]", out)
        out = _EMAIL_RE.sub("[EMAIL]", out)
        out = _SSN_RE.sub("[SSN]", out)
        out = _CARD_CANDIDATE_RE.sub(
            lambda m: "[CARD]" if _luhn_valid(re.sub(r"\D", "", m.group(0))) else m.group(0),
            out,
        )
        out = _PHONE_RE.sub("[PHONE]", out)
        out = _ADDRESS_RE.sub("[ADDRESS]", out)
        out = _UNIX_USER_RE.sub(r"\1[USER]", out)
        out = _WIN_USER_RE.sub(r"\1[USER]", out)

    for term in terms:
        t = term.strip()
        if len(t) >= 3:
            out = re.sub(re.escape(t), "[PRIVATE]", out, flags=re.IGNORECASE)

    return out


def scrub_url(
    raw_url: str | None,
    personal_terms: list[str] | None = None,
    enabled: bool = True,
) -> str | None:
    if not raw_url:
        return raw_url
    terms = personal_terms or []
    if not enabled and not terms:
        return raw_url

    try:
        parts = urlsplit(raw_url)
        if not parts.scheme or not parts.netloc:
            return scrub_text(raw_url, terms, enabled)
        kept_pairs: list[tuple[str, str]] = []
        for k, v in parse_qsl(parts.query, keep_blank_values=False):
            if enabled and _STRIP_PARAM_RE.match(k):
                continue
            if k.lower() in KEEP_QUERY_PARAMS or (len(v) <= 48 and "@" not in v):
                kept_pairs.append((k, scrub_text(v, terms, enabled) or ""))
        clean_path = scrub_text(parts.path, terms, enabled) or parts.path
        clean_query = urlencode(kept_pairs)
        return urlunsplit((parts.scheme, parts.netloc, clean_path, clean_query, ""))
    except Exception:
        return scrub_text(raw_url, terms, enabled)
