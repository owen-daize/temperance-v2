import { NextRequest, NextResponse } from "next/server";
import { apiKeyFromRequest, deviceFromApiKey, getCurrentUser } from "@/lib/auth";
import { execute, queryAll, queryOne } from "@/lib/db";
import { dispatchImmediatePartnerAlert } from "@/lib/notify";
import { encrypt } from "@/lib/crypto";

export const dynamic = "force-dynamic";

const VALID_PLATFORMS = new Set(["all", "linux", "windows", "android"]);

// Apps whose exemption warrants an elevated warning to the partner
const HIGH_RISK_EXEMPT_PATTERNS = [
  "chrome",
  "chromium",
  "firefox",
  "brave",
  "edge",
  "msedge",
  "opera",
  "vivaldi",
  "safari",
  "librewolf",
  "tor",
  "waterfox",
  "duckduckgo",
  "virtualbox",
  "vmware",
  "qemu",
  "kvm",
  "wsl",
  "mullvad",
  "wireguard",
  "openvpn",
  "protonvpn",
  "nordvpn",
  "expressvpn",
  "tailscale",
  "proxychains",
];

function isHighRiskApp(identifier: string, displayName: string): boolean {
  const combined = `${identifier} ${displayName}`.toLowerCase();
  return HIGH_RISK_EXEMPT_PATTERNS.some((p) => combined.includes(p));
}

async function resolveActor(req: NextRequest): Promise<{
  actorUserId: number;
  targetUserId: number;
  isPartnerRead: boolean;
  sourceLabel: string;
  deviceId: number | null;
} | null> {
  // 1. Device API key auth (Desktop & Android loggers)
  const apiKey = apiKeyFromRequest(req);
  if (apiKey) {
    const device = await deviceFromApiKey(apiKey);
    if (!device) return null;
    const devRow = await queryOne("SELECT name FROM devices WHERE id = ?", [device.id]);
    const devName = String(devRow?.name || `device #${device.id}`);
    return {
      actorUserId: Number(device.user_id),
      targetUserId: Number(device.user_id),
      isPartnerRead: false,
      sourceLabel: `device "${devName}"`,
      deviceId: Number(device.id),
    };
  }

  // 2. Web session auth
  const user = await getCurrentUser();
  if (!user) return null;

  const { searchParams } = new URL(req.url);
  const requestedUserId = searchParams.get("viewUser") || searchParams.get("userId");

  if (requestedUserId && Number(requestedUserId) !== user.id) {
    const targetId = Number(requestedUserId);
    const link = await queryOne(
      `SELECT 1 FROM partner_links WHERE user_id = ? AND partner_id = ?
       UNION
       SELECT 1 FROM users WHERE id = ? AND partner_id = ?`,
      [targetId, user.id, targetId, user.id]
    );
    if (!link) return null;
    return {
      actorUserId: user.id,
      targetUserId: targetId,
      isPartnerRead: true,
      sourceLabel: "web dashboard (partner)",
      deviceId: null,
    };
  }

  return {
    actorUserId: user.id,
    targetUserId: user.id,
    isPartnerRead: false,
    sourceLabel: "web dashboard",
    deviceId: null,
  };
}

/**
 * GET /api/v2/exemptions
 * Returns all app/program exemptions for the authenticated user (or monitored user when partner).
 */
export async function GET(req: NextRequest) {
  const actor = await resolveActor(req);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rows = await queryAll(
    `SELECT id, app_identifier, display_name, platform, reason, created_by, created_at
     FROM app_exemptions
     WHERE user_id = ?
     ORDER BY created_at DESC`,
    [actor.targetUserId]
  );

  return NextResponse.json({
    exemptions: rows.map((r) => ({
      id: Number(r.id),
      app_identifier: String(r.app_identifier),
      display_name: String(r.display_name),
      platform: String(r.platform || "all"),
      reason: String(r.reason || ""),
      created_by: Number(r.created_by),
      created_at: String(r.created_at),
      high_risk: isHighRiskApp(String(r.app_identifier), String(r.display_name)),
    })),
  });
}

/**
 * POST /api/v2/exemptions
 * Adds an app/program exemption and IMMEDIATELY alerts the accountability partner.
 */
export async function POST(req: NextRequest) {
  const actor = await resolveActor(req);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (actor.isPartnerRead) {
    return NextResponse.json(
      { error: "Only the account owner can add or remove app exemptions" },
      { status: 403 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const rawIdent = String(body?.app_identifier || body?.app_name || "").trim();
  const displayName = String(body?.display_name || rawIdent).trim().slice(0, 120);
  const appIdentifier = rawIdent.toLowerCase().slice(0, 140);
  const platform = VALID_PLATFORMS.has(String(body?.platform || "all").toLowerCase())
    ? String(body.platform).toLowerCase()
    : "all";
  const reason = String(body?.reason || "").trim().slice(0, 300);

  if (!appIdentifier) {
    return NextResponse.json(
      { error: "app_identifier (process name, app name, or Android package) is required" },
      { status: 400 }
    );
  }

  const now = new Date().toISOString();

  await execute(
    `INSERT INTO app_exemptions (user_id, app_identifier, display_name, platform, reason, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, app_identifier, platform)
     DO UPDATE SET display_name = excluded.display_name, reason = excluded.reason, created_at = excluded.created_at`,
    [actor.targetUserId, appIdentifier, displayName, platform, reason, actor.actorUserId, now]
  );

  const saved = await queryOne(
    `SELECT id, app_identifier, display_name, platform, reason, created_by, created_at
     FROM app_exemptions
     WHERE user_id = ? AND app_identifier = ? AND platform = ?`,
    [actor.targetUserId, appIdentifier, platform]
  );

  // Record in activity timeline if user has any device
  const deviceId =
    actor.deviceId ??
    Number(
      (
        await queryOne(
          "SELECT id FROM devices WHERE user_id = ? ORDER BY last_seen DESC LIMIT 1",
          [actor.targetUserId]
        )
      )?.id || 0
    );

  if (deviceId) {
    await execute(
      `INSERT INTO activity_events (
         user_id, device_id, timestamp, event_type, app_name, title, snippet, duration_sec, created_at
       ) VALUES (?, ?, ?, 'system_event', ?, ?, ?, 0, ?)`,
      [
        actor.targetUserId,
        deviceId,
        now,
        "temperance-exemptions",
        encrypt(`App exempted: ${displayName} (${appIdentifier})`),
        encrypt(
          `Platform: ${platform}. Added from ${actor.sourceLabel}.${reason ? ` Reason: ${reason}` : ""}`
        ),
        now,
      ]
    );
  }

  // ALWAYS notify accountability partner immediately
  const userRow = await queryOne("SELECT email FROM users WHERE id = ?", [actor.targetUserId]);
  const userEmail = String(userRow?.email || "User");
  const highRisk = isHighRiskApp(appIdentifier, displayName);

  const detailLines = [
    `${userEmail} added an app exemption from ${actor.sourceLabel}.`,
    `App / Program: ${displayName} (${appIdentifier})`,
    `Platform: ${platform === "all" ? "All devices" : platform}`,
    reason ? `Stated reason: ${reason}` : "No reason provided.",
    highRisk
      ? "Note: This app looks like a web browser, VM, or privacy/VPN tool — exempting it can hide activity from daily accountability reviews. Consider discussing this with them."
      : "Window titles and on-device OCR text will be skipped for this app while this exemption is active. You can view all active exemptions anytime in your Temperance dashboard.",
  ];

  const notifyResult = await dispatchImmediatePartnerAlert(actor.targetUserId, {
    subject: highRisk
      ? `Heads Up: Browser/Tool Exempted — ${displayName} (${userEmail})`
      : `App Exemption Added — ${displayName} (${userEmail})`,
    headline: highRisk
      ? `High-Risk App Exempted: ${displayName}`
      : `App Exempted from Logging: ${displayName}`,
    detail: detailLines.join("\n"),
    severity: highRisk ? "high" : "info",
    mandatory: true,
  });

  return NextResponse.json({
    ok: true,
    exemption: saved
      ? {
          id: Number(saved.id),
          app_identifier: String(saved.app_identifier),
          display_name: String(saved.display_name),
          platform: String(saved.platform),
          reason: String(saved.reason || ""),
          created_by: Number(saved.created_by),
          created_at: String(saved.created_at),
          high_risk: highRisk,
        }
      : null,
    partner_notified: notifyResult,
  });
}

/**
 * DELETE /api/v2/exemptions?id=123
 * Removes an app/program exemption and notifies the partner.
 */
export async function DELETE(req: NextRequest) {
  const actor = await resolveActor(req);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (actor.isPartnerRead) {
    return NextResponse.json(
      { error: "Only the account owner can modify app exemptions" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  let idParam = searchParams.get("id");
  let identParam = searchParams.get("app_identifier");
  if (!idParam && !identParam) {
    const body = await req.json().catch(() => ({}));
    if (body?.id) idParam = String(body.id);
    if (body?.app_identifier) identParam = String(body.app_identifier);
  }

  const existing = idParam
    ? await queryOne(
        "SELECT id, app_identifier, display_name, platform FROM app_exemptions WHERE id = ? AND user_id = ?",
        [Number(idParam), actor.targetUserId]
      )
    : identParam
      ? await queryOne(
          "SELECT id, app_identifier, display_name, platform FROM app_exemptions WHERE app_identifier = ? AND user_id = ? LIMIT 1",
          [identParam.trim().toLowerCase(), actor.targetUserId]
        )
      : null;

  if (!existing) {
    return NextResponse.json({ error: "Exemption not found" }, { status: 404 });
  }

  await execute("DELETE FROM app_exemptions WHERE id = ? AND user_id = ?", [
    Number(existing.id),
    actor.targetUserId,
  ]);

  const userRow = await queryOne("SELECT email FROM users WHERE id = ?", [actor.targetUserId]);
  const userEmail = String(userRow?.email || "User");

  await dispatchImmediatePartnerAlert(actor.targetUserId, {
    subject: `App Exemption Removed — ${existing.display_name} (${userEmail})`,
    headline: `App Exemption Removed: ${existing.display_name}`,
    detail: `${userEmail} removed the exemption for ${existing.display_name} (${existing.app_identifier}, ${existing.platform}) from ${actor.sourceLabel}. Activity in this app will now be logged normally.`,
    severity: "info",
    mandatory: true,
  });

  return NextResponse.json({ ok: true, removed_id: Number(existing.id) });
}
