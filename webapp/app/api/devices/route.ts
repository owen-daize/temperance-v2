import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { queryAll, queryOne, execute } from "@/lib/db";
import { sendDeviceRemovedEmail } from "@/lib/email";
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

  // Remove device access grants
  await execute("DELETE FROM device_access WHERE device_id = ?", [deviceId]);
  // Remove the device
  await execute("DELETE FROM devices WHERE id = ?", [deviceId]);

  // Notify user + partner
  try {
    await sendDeviceRemovedEmail(user.email, deviceName, user.email);
    // Notify partner if exists
    const partner = await queryOne(
      "SELECT email FROM users WHERE id = (SELECT partner_id FROM users WHERE id = ?) OR partner_id = ?",
      [user.id, user.id]
    );
    if (partner) {
      await sendDeviceRemovedEmail(String(partner.email), deviceName, user.email);
    }
  } catch (err) {
    console.error("Failed to send device removal email:", err);
  }

  return NextResponse.json({ ok: true });
}
