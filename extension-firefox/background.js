/**
 * Temperance v2 — Lightweight Passive Browser Logger (Firefox)
 */

const DAEMON_URL = "http://127.0.0.1:8080";
const BROWSER_ID = "firefox";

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

const SENSITIVE_SNIPPET_PATTERNS = [
  "1password.", "bitwarden.", "lastpass.", "dashlane.", "keepass",
  "chase.com", "bankofamerica.", "wellsfargo.", "citibank.", "capitalone.",
  "paypal.com", "venmo.com", "stripe.com", "vanguard.com", "fidelity.com",
  "schwab.com", "irs.gov", "mychart", "accounts.google.com", "login.microsoftonline.com",
];

let activeSession = null;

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

  if (parsed.searchQuery) {
    postLocal("/v2/event", {
      event_type: "search",
      browser: BROWSER_ID,
      domain: parsed.domain,
      title: parsed.searchQuery,
      url: parsed.cleanUrl,
    });
  }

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
    browser.tabs
      .sendMessage(tab.id, { action: "getBriefSummary" })
      .then((resp) => {
        if (resp && activeSession === session) {
          if (resp.title) session.title = resp.title;
          if (resp.snippet) session.snippet = resp.snippet;
        }
      })
      .catch(() => {});
  }
}

browser.tabs.onActivated.addListener(({ tabId }) => {
  browser.tabs.get(tabId).then(startTabSession).catch(() => {});
});

browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (tab.active && (changeInfo.status === "complete" || changeInfo.url)) {
    startTabSession(tab);
  }
});

browser.tabs.onRemoved.addListener((tabId) => {
  if (activeSession && activeSession.tabId === tabId) {
    flushActiveSession();
  }
});

browser.alarms.create("temperance-heartbeat", { periodInMinutes: 0.25 });
browser.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "temperance-heartbeat") sendHeartbeat();
});

sendHeartbeat();
