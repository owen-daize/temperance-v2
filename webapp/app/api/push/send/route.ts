import { NextRequest, NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import { sendPushToUser, sendPushToPartner } from "@/lib/push";

/**
 * Push notification send endpoint — used by the desktop daemon to send
 * push notifications (either as fallback when email fails, or as a
 * primary delivery method alongside email).
 *
 * Authenticated via device API key (same as /api/email).
 * Sends push to both the user and their accountability partner,
 * respecting each recipient's notification type preferences and
 * delivery method preferences (notify_via_push).
 *
 * When `fallback: true` is sent, push is delivered even if the recipient
 * hasn't enabled push as a primary method — this preserves the safety net
 * behavior when email delivery fails.
 */

const NOTIFICATION_DEFAULTS: Record<string, boolean> = {
  block_alerts: true,
  search_warnings: true,
  heartbeat: false,
  startup_shutdown: true,
  weekly_review: true,
  whitelist_changes: true,
  dev_mode_changes: true,
  notify_via_email: true,
  notify_via_push: false,
};

/**
 * Map the notification `type` field to the preference key.
 * Returns null for mandatory notifications that cannot be suppressed.
 */
function typeToPrefKey(type: string | undefined): string | null {
  if (!type) return null;

  const mapping: Record<string, string | null> = {
    block_alert: "block_alerts",
    block: "block_alerts",
    search_warning: "search_warnings",
    search: "search_warnings",
    heartbeat: "heartbeat",
    startup: "startup_shutdown",
    shutdown: "startup_shutdown",
    startup_shutdown: "startup_shutdown",
    weekly_review: "weekly_review",
    weekly_summary: "weekly_review",
    whitelist_change: "whitelist_changes",
    whitelist: "whitelist_changes",
    dev_mode_change: "dev_mode_changes",
    dev_mode: "dev_mode_changes",

    // Mandatory — always send
    technical_failure: null,
    uninstall_alert: null,
    uninstall: null,
    partner_invite: null,
    partner_removal: null,
    approval_request: null,
    approval_response: null,
  };

  return type in mapping ? mapping[type] : null;
}

function getUserPrefs(raw: string | null | undefined): Record<string, boolean> {
  let prefs: Record<string, boolean> = {};
  try {
    prefs = JSON.parse(String(raw || "{}"));
  } catch {
    prefs = {};
  }
  const result: Record<string, boolean> = {};
  for (const [key, defaultVal] of Object.entries(NOTIFICATION_DEFAULTS)) {
    result[key] = key in prefs ? prefs[key] : defaultVal;
  }
  return result;
}

export async function POST(req: NextRequest) {
  try {
    const { apiKey, title, body, url, type, fallback } = await req.json();

    if (!apiKey) {
      return NextResponse.json({ error: "API key required" }, { status: 401 });
    }

    const device = await queryOne(
      "SELECT d.id, d.user_id FROM devices d WHERE d.api_key = ?",
      [apiKey]
    );
    if (!device) {
      return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
    }

    if (!title || !body) {
      return NextResponse.json({ error: "title and body required" }, { status: 400 });
    }

    const userId = Number(device.user_id);
    const payload = { title, body, url: url || "/dashboard", tag: type || "temperance-alert" };
    const prefKey = typeToPrefKey(type);
    let delivered = 0;

    // Check user's prefs
    const userRow = await queryOne(
      "SELECT notification_prefs, partner_id FROM users WHERE id = ?",
      [userId]
    );
    const userPrefs = getUserPrefs(userRow?.notification_prefs as string);

    // Check if this notification type is enabled for the user
    const userTypeEnabled = !prefKey || (userPrefs[prefKey] ?? true);
    // Check if user wants push (either they enabled it, or this is a fallback)
    const userPushEnabled = userPrefs.notify_via_push || fallback;

    if (userTypeEnabled && userPushEnabled) {
      delivered += await sendPushToUser(userId, payload);
    }

    // Check partner's prefs
    if (userRow?.partner_id) {
      const partnerId = Number(userRow.partner_id);
      const partnerRow = await queryOne(
        "SELECT notification_prefs FROM users WHERE id = ?",
        [partnerId]
      );
      const partnerPrefs = getUserPrefs(partnerRow?.notification_prefs as string);

      const partnerTypeEnabled = !prefKey || (partnerPrefs[prefKey] ?? true);
      const partnerPushEnabled = partnerPrefs.notify_via_push || fallback;

      if (partnerTypeEnabled && partnerPushEnabled) {
        delivered += await sendPushToUser(partnerId, payload);
      }
    }

    return NextResponse.json({ ok: true, delivered });
  } catch (err: any) {
    console.error("Push send error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
