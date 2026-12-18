import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { queryAll, queryOne, execute } from "@/lib/db";
import { encrypt } from "@/lib/crypto";
import { sendDeviceRemovedEmail } from "@/lib/email";
import { dispatchImmediatePartnerAlert } from "@/lib/notify";
import crypto from "crypto";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const devices = await queryAll(
    "SELECT id, name, api_key, last_seen, created_at FROM devices WHERE user_id = ?",
    [user.id]
  );
  return NextResponse.json({ devices });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { name } = await req.json();
  if (!name) return NextResponse.json({ error: "Device name required" }, { status: 400 });

  const apiKey = `tmpr_${crypto.randomBytes(32).toString("hex")}`;
  const now = new Date().toISOString();

  await execute(
    "INSERT INTO devices (user_id, name, api_key, created_at) VALUES (?, ?, ?, ?)",
    [user.id, name, apiKey, now]
  );

  return NextResponse.json({ ok: true, apiKey, name });
}

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { deviceId } = await req.json();
  if (!deviceId) return NextResponse.json({ error: "Device ID required" }, { status: 400 });

  // Verify device belongs to this user
  const device = await queryOne(
    "SELECT id, name, user_id FROM devices WHERE id = ? AND user_id = ?",
    [deviceId, user.id]
  );
  if (!device) {
    return NextResponse.json({ error: "Device not found" }, { status: 404 });
  }

  const deviceName = String(device.name);
  const now = new Date().toISOString();

  // Log an integrity_event BEFORE removing the device so today's daily review records it
  // (generateDailyReportForUser uses LEFT JOIN devices so all prior unreviewed events survive too).
  await execute(
    `INSERT INTO activity_events (
       user_id, device_id, timestamp, event_type, app_name, title, snippet, duration_sec, created_at
     ) VALUES (?, ?, ?, 'integrity_event', 'account-settings', ?, ?, 0, ?)`,
    [
      user.id,
      deviceId,
      now,
      encrypt(`Device removed from account: ${deviceName}`),
      encrypt(`${user.email} removed linked device "${deviceName}" from their Temperance account.`),
      now,
    ]
  ).catch(() => {});

  // Remove device access grants
  await execute("DELETE FROM device_access WHERE device_id = ?", [deviceId]);
  // Remove the device
  await execute("DELETE FROM devices WHERE id = ?", [deviceId]);

  // Notify user + ALL linked partners (both partner_links and legacy partner_id, email + push)
  try {
    await sendDeviceRemovedEmail(user.email, deviceName, user.email);
    await dispatchImmediatePartnerAlert(user.id, {
      subject: `Temperance: ${user.email} removed device "${deviceName}"`,
      headline: `Device Removed: ${deviceName}`,
      detail: `${user.email} removed "${deviceName}" from their Temperance account. That device will no longer sync activity logs; any prior unreviewed events from today are still preserved for the daily report.`,
      severity: "high",
      mandatory: true,
    });
  } catch (err) {
    console.error("Failed to send device removal notification:", err);
  }

  return NextResponse.json({ ok: true });
}
