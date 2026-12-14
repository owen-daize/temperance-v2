import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { queryOne, execute } from "@/lib/db";

/**
 * Notification preference keys and their defaults.
 *
 * Stored per-role: {"user": {...}, "partner": {...}}
 *
 * Mandatory notifications (cannot be disabled):
 *   - Technical failure alerts
 *   - Uninstall alerts
 *   - Partner invite/removal
 *   - Approval requests/responses
 */

const NOTIFICATION_DEFAULTS: Record<string, boolean> = {
  // Temperance v2 preferences
  daily_report: true,
  immediate_alerts: true,
  policy_changes: true,
  notify_via_email: true,
  notify_via_push: false,
  // Legacy keys kept for backward compatibility
  block_alerts: true,
  search_warnings: true,
  heartbeat: false,
  startup_shutdown: true,
  weekly_review: true,
  whitelist_changes: true,
  dev_mode_changes: true,
};

const VALID_KEYS = new Set(Object.keys(NOTIFICATION_DEFAULTS));

function resolvePrefs(stored: Record<string, boolean>): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  for (const [key, defaultVal] of Object.entries(NOTIFICATION_DEFAULTS)) {
    result[key] = key in stored ? stored[key] : defaultVal;
  }
  return result;
}

/** Parse the stored JSON and extract role-scoped prefs. Migrates flat format to scoped. */
function parseStoredPrefs(raw: string, role: string): { all: Record<string, Record<string, boolean>>; current: Record<string, boolean> } {
  let parsed: any = {};
  try { parsed = JSON.parse(raw || "{}"); } catch { parsed = {}; }

  // Migrate flat format → scoped format
  if (!parsed.user && !parsed.partner) {
    // Old flat format — copy into both roles
    const flat = parsed as Record<string, boolean>;
    parsed = { user: { ...flat }, partner: { ...flat } };
  }

  const rolePrefs = (parsed[role] || {}) as Record<string, boolean>;
  return { all: parsed, current: rolePrefs };
}

/** GET — return current notification preferences for the authenticated user's active role */
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const row = await queryOne(
      "SELECT notification_prefs FROM users WHERE id = ?",
      [user.id]
    );

    const { current } = parseStoredPrefs(String(row?.notification_prefs || "{}"), user.role);

    return NextResponse.json({
      preferences: resolvePrefs(current),
      defaults: NOTIFICATION_DEFAULTS,
    });
  } catch (err: any) {
    console.error("GET /api/notifications error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}

/** PUT — update notification preferences for the authenticated user's active role */
export async function PUT(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const body = await req.json();
    const { preferences } = body;

    if (!preferences || typeof preferences !== "object") {
      return NextResponse.json({ error: "preferences object required" }, { status: 400 });
    }

    // Validate keys — only allow known notification types
    const cleaned: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(preferences)) {
      if (VALID_KEYS.has(key) && typeof value === "boolean") {
        cleaned[key] = value;
      }
    }

    // Read existing, update just this role's prefs
    const row = await queryOne(
      "SELECT notification_prefs FROM users WHERE id = ?",
      [user.id]
    );
    const { all } = parseStoredPrefs(String(row?.notification_prefs || "{}"), user.role);
    all[user.role] = cleaned;

    await execute(
      "UPDATE users SET notification_prefs = ? WHERE id = ?",
      [JSON.stringify(all), user.id]
    );

    return NextResponse.json({ ok: true, preferences: resolvePrefs(cleaned) });
  } catch (err: any) {
    console.error("PUT /api/notifications error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
