/**
 * Temperance v2 — Lightweight Passive Browser Logger (Firefox)
 *
 * Persists activeSession across MV3 event-page idle sleep, checkpoints dwell time
 * every 30s, preserves video/item IDs in sanitized URLs, and sends heartbeats on
 * alarm + tab activation/navigation + startup/install.
 */

const DAEMON_URL = "http://127.0.0.1:8080";
const BROWSER_ID = "firefox";
const SESSION_KEY = "temperance_active_session";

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

const KEEP_QUERY_PARAMS = new Set(["v", "list", "id", "p", "article", "story", "topic", "watch"]);

const SENSITIVE_SNIPPET_PATTERNS = [
  "1password.", "bitwarden.", "lastpass.", "dashlane.", "keepass",
  "chase.com", "bankofamerica.", "wellsfargo.", "citibank.", "capitalone.",
  "paypal.com", "venmo.com", "stripe.com", "vanguard.com", "fidelity.com",
  "schwab.com", "irs.gov", "mychart", "accounts.google.com", "login.microsoftonline.com",
];

function getStorageArea() {
  return browser.storage?.session || browser.storage?.local || null;
}

async function loadSession() {
  const area = getStorageArea();
  if (!area) return null;
  try {
    const res = await area.get(SESSION_KEY);
    return res?.[SESSION_KEY] || null;
  } catch {
    return null;
  }
}

async function saveSession(session) {
  const area = getStorageArea();
  if (!area) return;
  try {
    if (session) await area.set({ [SESSION_KEY]: session });
    else await area.remove(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

async function postLocal(path, body) {
  try {
    await fetch(`${DAEMON_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
    });
  } catch {
    /* ignore */
  }
}

async function sendHeartbeat() {
  await postLocal("/v2/heartbeat", { browser: BROWSER_ID, family: "firefox" });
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

    const kept = new URLSearchParams();
    for (const [k, v] of u.searchParams.entries()) {
      if (KEEP_QUERY_PARAMS.has(k.toLowerCase()) && v) {
        kept.set(k, v.slice(0, 64));
      }
    }
    const qs = kept.toString();
    return {
      domain: host,
      cleanUrl: qs ? `${u.origin}${u.pathname}?${qs}` : `${u.origin}${u.pathname}`,
      searchQuery: null,
    };
  } catch {
    return null;
  }
}

function isSensitiveDomain(domain) {
  return SENSITIVE_SNIPPET_PATTERNS.some((p) => domain.includes(p));
}

async function flushActiveSession(keepOpen = false) {
  const session = await loadSession();
  if (!session) return;
  const now = Date.now();
  const dur = Math.max(1, Math.round((now - session.startedAt) / 1000));
  await postLocal("/v2/event", {
    event_type: "page_visit",
    browser: BROWSER_ID,
    domain: session.domain,
    url: session.url,
    title: session.title,
    snippet: session.snippet,
    duration_sec: dur,
  });
  if (keepOpen) {
    session.startedAt = now;
    await saveSession(session);
  } else {
    await saveSession(null);
  }
}

async function refreshSummaryForTab(tabId, expectedUrl) {
  try {
    const resp = await browser.tabs.sendMessage(tabId, { action: "getBriefSummary" });
    if (!resp) return;
    const cur = await loadSession();
    if (!cur || cur.tabId !== tabId || cur.url !== expectedUrl) return;
    let changed = false;
    if (resp.title && resp.title !== cur.title) {
      cur.title = resp.title;
      changed = true;
    }
    if (resp.snippet && resp.snippet !== cur.snippet) {
      cur.snippet = resp.snippet;
      changed = true;
    }
    if (changed) await saveSession(cur);
  } catch {
    /* ignore */
  }
}

async function startTabSession(tab, isComplete = false) {
  if (!tab || !tab.url) return;
  const parsed = sanitizeUrl(tab.url);
  if (!parsed) {
    await flushActiveSession(false);
    return;
  }

  const existing = await loadSession();
  if (parsed.searchQuery) {
    const sameSearch =
      existing &&
      existing.lastSearchQuery === parsed.searchQuery &&
      existing.domain === parsed.domain;
    if (!sameSearch) {
      await postLocal("/v2/event", {
        event_type: "search",
        browser: BROWSER_ID,
        domain: parsed.domain,
        title: parsed.searchQuery,
        url: parsed.cleanUrl,
      });
    }
  }

  if (existing && existing.url === parsed.cleanUrl && existing.tabId === tab.id) {
    let dirty = false;
    if (tab.title && tab.title !== existing.title) {
      existing.title = tab.title;
      dirty = true;
    }
    if (parsed.searchQuery && parsed.searchQuery !== existing.lastSearchQuery) {
      existing.lastSearchQuery = parsed.searchQuery;
      dirty = true;
    }
    if (dirty) await saveSession(existing);
    if (isComplete && !existing.snippet && !isSensitiveDomain(parsed.domain) && tab.id !== undefined) {
      await refreshSummaryForTab(tab.id, parsed.cleanUrl);
    }
    return;
  }

  await flushActiveSession(false);
  const session = {
    tabId: tab.id,
    url: parsed.cleanUrl,
    domain: parsed.domain,
    title: tab.title || "",
    snippet: "",
    lastSearchQuery: parsed.searchQuery || "",
    startedAt: Date.now(),
  };
  await saveSession(session);

  if (!isSensitiveDomain(parsed.domain) && tab.id !== undefined) {
    await refreshSummaryForTab(tab.id, parsed.cleanUrl);
  }
}

browser.tabs.onActivated.addListener(({ tabId }) => {
  sendHeartbeat();
  browser.tabs.get(tabId).then((t) => startTabSession(t, t?.status === "complete")).catch(() => {});
});

browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (tab.active && (changeInfo.status === "complete" || changeInfo.url)) {
    sendHeartbeat();
    startTabSession(tab, changeInfo.status === "complete");
  }
});

browser.tabs.onRemoved.addListener(async (tabId) => {
  const cur = await loadSession();
  if (cur && cur.tabId === tabId) {
    await flushActiveSession(false);
  }
});

browser.alarms.create("temperance-heartbeat", { periodInMinutes: 0.5 });
browser.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "temperance-heartbeat") {
    await sendHeartbeat();
    const cur = await loadSession();
    if (cur && Date.now() - cur.startedAt >= 28_000) {
      await flushActiveSession(true);
    }
  }
});

browser.runtime.onStartup.addListener(sendHeartbeat);
browser.runtime.onInstalled.addListener(sendHeartbeat);
sendHeartbeat();
