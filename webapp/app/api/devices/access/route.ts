import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, getPartnerFor } from "@/lib/auth";
import { queryAll, queryOne, execute } from "@/lib/db";

// GET: get device access settings for partner
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const partner = await getPartnerFor(user.id);
  if (!partner) return NextResponse.json({ error: "No partner linked" }, { status: 400 });

  // Get all user's devices
  const targetUserId = user.role === "user" ? user.id : partner.id;
  const partnerId = user.role === "user" ? partner.id : user.id;

  const devices = await queryAll("SELECT id, name FROM devices WHERE user_id = ?", [targetUserId]);

  // Check if "all devices" mode is on
  const allAccess = await queryOne(
    "SELECT value FROM synced_settings WHERE user_id = ? AND key = 'partner_all_devices'",
    [targetUserId]
  );
  const allDevices = allAccess?.value === "1";

  // Get specifically granted device IDs
  const granted = await queryAll(
    "SELECT device_id FROM device_access WHERE partner_id = ?",
    [partnerId]
  );
  const grantedIds = granted.map(r => Number(r.device_id));

  return NextResponse.json({
    devices: devices.map(d => ({
      id: Number(d.id),
      name: String(d.name),
      granted: allDevices || grantedIds.includes(Number(d.id)),
    })),
    allDevices,
  });
}

// POST: update device access (only the primary user can do this)
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "user") return NextResponse.json({ error: "Only primary users can manage device access" }, { status: 403 });

  const partner = await getPartnerFor(user.id);
  if (!partner) return NextResponse.json({ error: "No partner linked" }, { status: 400 });

  const { allDevices, deviceIds } = await req.json();
  const now = new Date().toISOString();

  // Save "all devices" preference (delete + insert since NULL in UNIQUE doesn't conflict)
  await execute("DELETE FROM synced_settings WHERE user_id = ? AND key = 'partner_all_devices'", [user.id]);
  await execute(
    "INSERT INTO synced_settings (user_id, device_id, key, value, updated_at) VALUES (?, NULL, 'partner_all_devices', ?, ?)",
    [user.id, allDevices ? "1" : "0", now]
  );

  if (!allDevices && Array.isArray(deviceIds)) {
    // Clear existing grants and re-add selected ones
    await execute("DELETE FROM device_access WHERE partner_id = ?", [partner.id]);
    for (const id of deviceIds) {
      // Verify device belongs to user
      const device = await queryOne("SELECT id FROM devices WHERE id = ? AND user_id = ?", [id, user.id]);
      if (device) {
        await execute(
          "INSERT OR IGNORE INTO device_access (partner_id, device_id, granted_at) VALUES (?, ?, ?)",
          [partner.id, Number(device.id), now]
        );
      }
    }
  }

  return NextResponse.json({ ok: true });
}
