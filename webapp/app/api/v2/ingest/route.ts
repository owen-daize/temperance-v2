import { NextRequest, NextResponse } from "next/server";
import { apiKeyFromRequest, deviceFromApiKey } from "@/lib/auth";
import { ensureDb, execute, queryAll } from "@/lib/db";
import { encrypt } from "@/lib/crypto";
import { getAiUserSettings } from "@/lib/ai-review";
import { isSensitiveSnippetDomain, scrubPiiText, scrubPiiUrl } from "@/lib/pii";

const VALID_EVENT_TYPES = new Set([
  "page_visit",
  "search",
  "app_session",
  "ocr_snapshot",
  "system_event",
  "integrity_event",
]);

/**
 * POST /api/v2/ingest
 *
 * Lightweight batch ingestion endpoint for Temperance v2 Desktop & Android loggers.
 * Authenticated via device API key (`x-api-key` or `Authorization: Bearer`).
 *
 * Body:
 *   {
 *     platform?: "linux" | "windows" | "android",
 *     client_version?: string,
 *     events: [{
 *       timestamp: ISO string,
 *       event_type: "page_visit" | "search" | "app_session" | "ocr_snapshot" | "system_event" | "integrity_event",
 *       app_name?: string,
 *       domain?: string,
 *       title?: string,
 *       url?: string,
 *       snippet?: string,
 *       duration_sec?: number,
 *       metadata?: object
 *     }]
 *   }
 */
export async function POST(req: NextRequest) {
  try {
    const apiKey = apiKeyFromRequest(req);
    const device = await deviceFromApiKey(apiKey);
    if (!device) {
      return NextResponse.json({ error: "Invalid or missing device API key" }, { status: 401 });
    }

    const body = await req.json();
    const now = new Date().toISOString();

    const platform =
      typeof body?.platform === "string" && ["linux", "windows", "android"].includes(body.platform)
        ? body.platform
        : null;
    const clientVersion =
      typeof body?.client_version === "string" ? body.client_version.slice(0, 32) : null;

    // Update device heartbeat + metadata WITHOUT silently clearing 'stopped_by_user'
    // (only an explicit POST /api/v2/logging-state { action: "resume" } resumes logging).
    await execute(
      `UPDATE devices
       SET last_seen = ?,
           logging_status = CASE
             WHEN logging_status = 'stopped_by_user' THEN 'stopped_by_user'
             ELSE 'active'
           END,
           platform = COALESCE(?, platform),
           client_version = COALESCE(?, client_version)
       WHERE id = ?`,
      [now, platform, clientVersion, device.id]
    );

    // Fetch active app exemptions + privacy scrubbing settings so loggers stay in sync
    const [exemptRows, aiSettings] = await Promise.all([
      queryAll(
        `SELECT id, app_identifier, display_name, platform, reason
         FROM app_exemptions
         WHERE user_id = ? AND (platform = 'all' OR platform = ?)`,
        [device.user_id, platform || "all"]
      ),
      getAiUserSettings(device.user_id),
    ]);
    const exemptApps = exemptRows.map((r) => ({
      id: Number(r.id),
      app_identifier: String(r.app_identifier),
      display_name: String(r.display_name),
      platform: String(r.platform),
      reason: String(r.reason || ""),
    }));
    const piiEnabled = aiSettings.pii_scrubbing_enabled;
    const personalTerms = aiSettings.personal_redaction_terms;

    const rawEvents = Array.isArray(body?.events) ? body.events : [];
    if (rawEvents.length === 0) {
      return NextResponse.json({
        ok: true,
        ingested: 0,
        exempt_apps: exemptApps,
        pii_scrubbing_enabled: piiEnabled,
        personal_redaction_terms: personalTerms,
      });
    }

    // Cap batch size per request to prevent abuse
    const batch = rawEvents.slice(0, 500);
    const client = await ensureDb();

    const stmts = [];
    for (const ev of batch) {
      const eventType = String(ev?.event_type || "");
      if (!VALID_EVENT_TYPES.has(eventType)) continue;

      // Validate & clamp client timestamp so backdated/future clocks cannot dodge review windows
      const nowMs = Date.now();
      let ts = now;
      if (typeof ev?.timestamp === "string" && ev.timestamp) {
        const parsedMs = Date.parse(ev.timestamp);
        if (
          Number.isFinite(parsedMs) &&
          parsedMs >= nowMs - 14 * 24 * 60 * 60 * 1000 &&
          parsedMs <= nowMs + 15 * 60 * 1000
        ) {
          ts = new Date(parsedMs).toISOString();
        }
      }
      const appName = typeof ev?.app_name === "string" ? ev.app_name.slice(0, 120) : null;
      const domain = typeof ev?.domain === "string" ? ev.domain.slice(0, 200) : null;
      const cleanTitle =
        typeof ev?.title === "string" && ev.title
          ? scrubPiiText(ev.title.slice(0, 300), personalTerms, piiEnabled)
          : null;
      const cleanUrl =
        typeof ev?.url === "string" && ev.url
          ? scrubPiiUrl(ev.url.slice(0, 600), personalTerms, piiEnabled)
          : null;
      const cleanSnippet =
        typeof ev?.snippet === "string" && ev.snippet && !isSensitiveSnippetDomain(domain)
          ? scrubPiiText(ev.snippet.slice(0, 800), personalTerms, piiEnabled)
          : null;
      const title = cleanTitle ? encrypt(cleanTitle) : null;
      const url = cleanUrl ? encrypt(cleanUrl) : null;
      const snippet = cleanSnippet ? encrypt(cleanSnippet) : null;
      const durationSec = Math.max(0, Math.min(86400, Number(ev?.duration_sec || 0) || 0));
      const metadata =
        ev?.metadata && typeof ev.metadata === "object"
          ? encrypt(JSON.stringify(ev.metadata).slice(0, 1000))
          : null;

      stmts.push({
        sql: `INSERT INTO activity_events (
                user_id, device_id, timestamp, event_type, app_name, domain,
                title, url, snippet, duration_sec, metadata, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          device.user_id,
          device.id,
          ts,
          eventType,
          appName,
          domain,
          title,
          url,
          snippet,
          durationSec,
          metadata,
          now,
        ],
      });
    }

    if (stmts.length > 0) {
      await client.batch(stmts, "write");
    }

    return NextResponse.json({
      ok: true,
      ingested: stmts.length,
      exempt_apps: exemptApps,
      pii_scrubbing_enabled: piiEnabled,
      personal_redaction_terms: personalTerms,
    });
  } catch (err: any) {
    console.error("POST /api/v2/ingest error:", err);
    return NextResponse.json({ error: err?.message || "Ingest failed" }, { status: 500 });
  }
}
