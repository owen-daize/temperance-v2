/**
 * Temperance v2 — Compact Page Summary Extractor (Content Script)
 *
 * Returns only page title, meta description, and a short (~350 char) lead excerpt.
 * Never reads form inputs, password fields, or full private message threads.
 */

const SENSITIVE_SNIPPET_HOSTS = [
  "chase.com", "bankofamerica.com", "wellsfargo.com", "capitalone.com", "citi.com",
  "paypal.com", "venmo.com", "fidelity.com", "vanguard.com", "schwab.com",
  "bitwarden.com", "1password.com", "lastpass.com", "dashlane.com",
  "mail.google.com", "outlook.live.com", "outlook.office.com", "mail.proton.me", "mail.yahoo.com",
  "mychart", "patientportal", "turbotax.intuit.com", "hrblock.com", "irs.gov", "adp.com", "gusto.com",
];

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.action !== "getBriefSummary") return false;

  const host = (window.location.hostname || "").toLowerCase();
  if (host === "127.0.0.1" || host === "localhost") {
    sendResponse({ title: "", snippet: "" });
    return true;
  }

  // Never scrape private text bodies on banking, webmail, medical, password-manager, or tax portals
  if (SENSITIVE_SNIPPET_HOSTS.some((p) => host.includes(p))) {
    sendResponse({ title: (document.title || "").slice(0, 120), snippet: "" });
    return true;
  }

  const parts = [];
  const meta = document.querySelector('meta[name="description"]');
  if (meta?.content) {
    parts.push(meta.content.trim());
  }

  const h1 = document.querySelector("h1");
  if (h1?.textContent) {
    const t = h1.textContent.trim();
    if (t && !parts.includes(t)) parts.push(t);
  }

  const paragraphs = document.querySelectorAll("main p, article p, p");
  for (const p of paragraphs) {
    const txt = (p.textContent || "").replace(/\s+/g, " ").trim();
    if (txt.length >= 30) {
      parts.push(txt);
      if (parts.join(" ").length >= 350) break;
    }
  }

  sendResponse({
    title: (document.title || "").slice(0, 200),
    snippet: parts.join(" — ").slice(0, 380),
  });
  return true;
});
