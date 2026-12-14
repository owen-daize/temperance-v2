/**
 * Temperance v2 — Compact Page Summary Extractor (Firefox Content Script)
 */

const SENSITIVE_SNIPPET_HOSTS = [
  "chase.com", "bankofamerica.com", "wellsfargo.com", "capitalone.com", "citi.com",
  "paypal.com", "venmo.com", "fidelity.com", "vanguard.com", "schwab.com",
  "bitwarden.com", "1password.com", "lastpass.com", "dashlane.com",
  "mail.google.com", "outlook.live.com", "outlook.office.com", "mail.proton.me", "mail.yahoo.com",
  "mychart", "patientportal", "turbotax.intuit.com", "hrblock.com", "irs.gov", "adp.com", "gusto.com",
];

browser.runtime.onMessage.addListener((message) => {
  if (message?.action !== "getBriefSummary") return;

  const host = (window.location.hostname || "").toLowerCase();
  if (host === "127.0.0.1" || host === "localhost") {
    return Promise.resolve({ title: "", snippet: "" });
  }

  if (SENSITIVE_SNIPPET_HOSTS.some((p) => host.includes(p))) {
    return Promise.resolve({ title: (document.title || "").slice(0, 120), snippet: "" });
  }

  const parts = [];
  const meta = document.querySelector('meta[name="description"]');
  if (meta?.content) parts.push(meta.content.trim());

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

  return Promise.resolve({
    title: (document.title || "").slice(0, 200),
    snippet: parts.join(" — ").slice(0, 380),
  });
});
