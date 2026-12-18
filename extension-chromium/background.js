/**
 * Temperance v2 — Lightweight Passive Browser Logger (Chromium)
 *
 * Zero real-time AI calls, zero blocking overlays, zero DNR rulesets.
 * Responsibilities:
 *   1. Heartbeat to local daemon (127.0.0.1:8080/v2/heartbeat) every 15s.
 *   2. Log page visits (sanitized URL, title, dwell time, compact snippet) and
 *      search queries to 127.0.0.1:8080/v2/event for the once-daily AI review.
 */

const DAEMON_URL = "http://127.0.0.1:8080";
const BROWSER_ID = "chromium";

const SEARCH_ENGINES = {
  "google.com": "q",
  "google.ca": "q",
  "google.co.uk": "q",
  "bing.com": "q",
  "duckduckgo.com": "q",
  "search.yahoo.com": "p",
  "startpage.com": "query",
  "ecosia.org": "q",
  "search.brave.com": "q",
};

// Skip page text snippets on password managers and financial portals (still logs domain)
const SENSITIVE_SNIPPET_PATTERNS = [
  "1password.", "bitwarden.", "lastpass.", "dashlane.", "keepass",
  "chase.com", "bankofamerica.", "wellsfargo.", "citibank.", "capitalone.",
  "paypal.com", "venmo.com", "stripe.com", "vanguard.com", "fidelity.com",
  "schwab.com", "irs.gov", "mychart", "accounts.google.com", "login.microsoftonline.com",
];

let activeSession = null; // { tabId, url, domain, title, snippet, startedAt }

function postLocal(path, body) {
  fetch(`${DAEMON_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {});
}

function sendHeartbeat() {
  postLocal("/v2/heartbeat", { browser: BROWSER_ID });
}

function sanitizeUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "localhost" || host === "127.0.0.1") return null;

    const searchParam = SEARCH_ENGINES[host];
    if (searchParam) {
      const q = u.searchParams.get(searchParam);
      return {
        domain: host,
        cleanUrl: `${u.origin}${u.pathname}`,
        searchQuery: q ? q.trim() : null,
      };
    }

    // Strip query string on non-search pages for privacy & compact logs
    return {
      domain: host,
      cleanUrl: `${u.origin}${u.pathname}`,
      searchQuery: null,
    };
  } catch {
    return null;
  }
}

function isSensitiveDomain(domain) {
  return SENSITIVE_SNIPPET_PATTERNS.some((p) => domain.includes(p));
}

function flushActiveSession() {
  if (!activeSession) return;
  const dur = Math.max(1, Math.round((Date.now() - activeSession.startedAt) / 1000));
  postLocal("/v2/event", {
    event_type: "page_visit",
    browser: BROWSER_ID,
    domain: activeSession.domain,
    url: activeSession.url,
    title: activeSession.title,
    snippet: activeSession.snippet,
    duration_sec: dur,
  });
  activeSession = null;
}

function startTabSession(tab) {
  if (!tab || !tab.url) return;
  const parsed = sanitizeUrl(tab.url);
  if (!parsed) {
    flushActiveSession();
    return;
  }

  // Log search queries immediately
  if (parsed.searchQuery) {
    postLocal("/v2/event", {
      event_type: "search",
      browser: BROWSER_ID,
      domain: parsed.domain,
      title: parsed.searchQuery,
      url: parsed.cleanUrl,
    });
  }

  // Same page already tracked? Just update title.
  if (activeSession && activeSession.url === parsed.cleanUrl) {
    if (tab.title) activeSession.title = tab.title;
    return;
  }

  flushActiveSession();
  const session = {
    tabId: tab.id,
    url: parsed.cleanUrl,
    domain: parsed.domain,
    title: tab.title || "",
    snippet: "",
    startedAt: Date.now(),
  };
  activeSession = session;

  if (!isSensitiveDomain(parsed.domain) && tab.id !== undefined) {
    chrome.tabs.sendMessage(tab.id, { action: "getBriefSummary" }, (resp) => {
      if (chrome.runtime.lastError || !resp) return;
      if (activeSession === session) {
        if (resp.title) session.title = resp.title;
        if (resp.snippet) session.snippet = resp.snippet;
      }
    });
  }
}

// Track navigations & tab switches (also refresh daemon heartbeat so Chrome alarm throttling never causes false timeouts)
chrome.tabs.onActivated.addListener(({ tabId }) => {
  sendHeartbeat();
  chrome.tabs.get(tabId, (tab) => {
    if (!chrome.runtime.lastError && tab) startTabSession(tab);
  });
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (tab.active && (changeInfo.status === "complete" || changeInfo.url)) {
    sendHeartbeat();
    startTabSession(tab);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (activeSession && activeSession.tabId === tabId) {
    flushActiveSession();
  }
});

// Keepalive heartbeat via alarms (MV3 enforces a 30s / 0.5m minimum period for packed extensions)
chrome.alarms.create("temperance-heartbeat", { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "temperance-heartbeat") {
    sendHeartbeat();
  }
});

chrome.runtime.onStartup.addListener(sendHeartbeat);
chrome.runtime.onInstalled.addListener(sendHeartbeat);
sendHeartbeat();
