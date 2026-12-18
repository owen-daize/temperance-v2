/**
 * Temperance v2 — Lightweight Passive Browser Logger (Chromium)
 *
 * Zero real-time AI calls, zero blocking overlays, zero DNR rulesets.
 * Responsibilities:
 *   1. Identify exact browser brand (chrome/brave/edge/vivaldi/opera/chromium) and
 *      heartbeat to local daemon (127.0.0.1:8080/v2/heartbeat) every 30s + on nav.
 *   2. Persist activeSession in chrome.storage.session so MV3 service worker sleep
 *      never drops page visits, and checkpoint long dwell times every 30s.
 *   3. Log page visits (sanitized URL preserving video/item IDs, title, dwell time,
 *      compact snippet) and search queries to 127.0.0.1:8080/v2/event.
 */

const DAEMON_URL = "http://127.0.0.1:8080";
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

// Keep identifying content query params (e.g. YouTube video IDs) while stripping tracking params
const KEEP_QUERY_PARAMS = new Set(["v", "list", "id", "p", "article", "story", "topic", "watch"]);

// Skip page text snippets on password managers and financial portals (still logs domain)
const SENSITIVE_SNIPPET_PATTERNS = [
  "1password.", "bitwarden.", "lastpass.", "dashlane.", "keepass",
  "chase.com", "bankofamerica.", "wellsfargo.", "citibank.", "capitalone.",
  "paypal.com", "venmo.com", "stripe.com", "vanguard.com", "fidelity.com",
  "schwab.com", "irs.gov", "mychart", "accounts.google.com", "login.microsoftonline.com",
];

let cachedBrowserId = null;

async function detectBrowserId() {
  if (cachedBrowserId) return cachedBrowserId;
  try {
    if (navigator.brave && typeof navigator.brave.isBrave === "function") {
      if (await navigator.brave.isBrave()) {
        cachedBrowserId = "brave";
        return cachedBrowserId;
      }
    }
  } catch {
    /* ignore */
  }
  const ua = (navigator.userAgent || "").toLowerCase();
  const brands = (navigator.userAgentData?.brands || [])
    .map((b) => String(b.brand || "").toLowerCase())
    .join(" ");
  const combined = `${ua} ${brands}`;
  if (combined.includes("brave")) cachedBrowserId = "brave";
  else if (combined.includes("edg/") || combined.includes("edge")) cachedBrowserId = "edge";
  else if (combined.includes("vivaldi")) cachedBrowserId = "vivaldi";
  else if (combined.includes("opr/") || combined.includes("opera")) cachedBrowserId = "opera";
  else if (combined.includes("google chrome")) cachedBrowserId = "chrome";
  else cachedBrowserId = "chromium";
  return cachedBrowserId;
}

function getStorageArea() {
  return chrome.storage?.session || chrome.storage?.local || null;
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
    if (session) {
      await area.set({ [SESSION_KEY]: session });
    } else {
      await area.remove(SESSION_KEY);
    }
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
    /* daemon offline or restarting */
  }
}

async function sendHeartbeat() {
  const browser = await detectBrowserId();
  await postLocal("/v2/heartbeat", { browser, family: "chromium" });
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
  const browser = await detectBrowserId();

  await postLocal("/v2/event", {
    event_type: "page_visit",
    browser,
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
    chrome.tabs.sendMessage(tabId, { action: "getBriefSummary" }, async (resp) => {
      if (chrome.runtime.lastError || !resp) return;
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
      if (changed) {
        await saveSession(cur);
      }
    });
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

  const browser = await detectBrowserId();
  const existing = await loadSession();

  // Log search queries once per distinct query+url
  if (parsed.searchQuery) {
    const sameSearch =
      existing &&
      existing.lastSearchQuery === parsed.searchQuery &&
      existing.domain === parsed.domain;
    if (!sameSearch) {
      await postLocal("/v2/event", {
        event_type: "search",
        browser,
        domain: parsed.domain,
        title: parsed.searchQuery,
        url: parsed.cleanUrl,
      });
    }
  }

  // Same page already tracked? Update title and re-fetch summary on "complete" (fixes document_idle race!)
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

// Track navigations & tab switches
chrome.tabs.onActivated.addListener(({ tabId }) => {
  sendHeartbeat();
  chrome.tabs.get(tabId, (tab) => {
    if (!chrome.runtime.lastError && tab) startTabSession(tab, tab.status === "complete");
  });
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (tab.active && (changeInfo.status === "complete" || changeInfo.url)) {
    sendHeartbeat();
    startTabSession(tab, changeInfo.status === "complete");
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const cur = await loadSession();
  if (cur && cur.tabId === tabId) {
    await flushActiveSession(false);
  }
});

// Keepalive heartbeat + periodic dwell-time checkpoint (MV3 enforces 30s / 0.5m minimum)
chrome.alarms.create("temperance-heartbeat", { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "temperance-heartbeat") {
    await sendHeartbeat();
    const cur = await loadSession();
    if (cur && Date.now() - cur.startedAt >= 28_000) {
      await flushActiveSession(true);
    }
  }
});

chrome.runtime.onStartup.addListener(sendHeartbeat);
chrome.runtime.onInstalled.addListener(sendHeartbeat);
sendHeartbeat();
