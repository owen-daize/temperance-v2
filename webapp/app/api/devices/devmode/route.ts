import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { queryOne, execute } from "@/lib/db";

/**
 * Remote dev mode management endpoint.
 *
 * POST actions:
 *   - "kill"    — Partner kills dev mode + imposes 24hr cooldown
 *   - "clear"   — Partner lifts the 24hr cooldown early
 *
 * Only the accountability partner can use this endpoint.
 * Only available when the monitored device is in strict mode.
 */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const { deviceId, action } = body;
  if (!deviceId || !action) {
    return NextResponse.json({ error: "deviceId and action required" }, { status: 400 });
  }
  if (!["kill", "clear"].includes(action)) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  const device = await queryOne(
    "SELECT id, user_id, name FROM devices WHERE id = ?",
    [deviceId]
  );
  if (!device) {
    return NextResponse.json({ error: "Device not found" }, { status: 404 });
  }

  const deviceOwnerId = Number(device.user_id);
  const deviceName = String(device.name);

  // Only partners can use this endpoint
  let isPartner = false;
  const link = await queryOne(
    "SELECT id FROM partner_links WHERE user_id = ? AND partner_id = ?",
    [deviceOwnerId, user.id]
  );
  if (link) {
    isPartner = true;
  } else {
    const owner = await queryOne(
      "SELECT partner_id FROM users WHERE id = ?",
      [deviceOwnerId]
    );
    if (owner && Number(owner.partner_id) === user.id) {
      isPartner = true;
    }
  }

  if (!isPartner) {
    return NextResponse.json(
      { error: "Only the accountability partner can manage dev mode remotely" },
      { status: 403 }
    );
  }

  // Check accountability level — only available in strict mode
  const levelRow = await queryOne(
    "SELECT value FROM synced_settings WHERE device_id = ? AND key = 'accountability_level'",
    [deviceId]
  );
  const level = levelRow ? String(levelRow.value) : "unsafe";
  if (level !== "strict") {
    return NextResponse.json(
      { error: "Remote dev mode control is only available in strict mode" },
      { status: 403 }
    );
  }

  // Create an approval request that the device daemon will pick up and apply
  const requestType = action === "kill" ? "remote_kill_dev_session" : "clear_dev_mode_cooldown";
  const description = action === "kill"
    ? `Partner remotely killed dev mode on ${deviceName} (24hr cooldown)`
    : `Partner cleared dev mode cooldown on ${deviceName}`;

  await execute(
    `INSERT INTO approval_requests (user_id, device_id, request_type, details, status, created_at, resolved_at, resolved_by, applied)
     VALUES (?, ?, ?, '{}', 'approved', datetime('now'), datetime('now'), ?, 0)`,
    [deviceOwnerId, deviceId, requestType, user.id]
  );

  return NextResponse.json({
    ok: true,
    message: description,
  });
}
