import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { queryOne, execute } from "@/lib/db";
import { randomBytes } from "crypto";

/**
 * Admin requests diagnostic access for a device.
 * Creates a pending diagnostic_bundles row and flags the device.
 */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  // Verify admin role
  const userRow = await queryOne("SELECT role FROM users WHERE id = ?", [user.id]);
  const role = String(userRow?.role ?? "");
  if (!userRow || (role !== "admin" && role !== "owner")) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const deviceId = body.deviceId;
  if (!deviceId) {
    return NextResponse.json({ error: "deviceId required" }, { status: 400 });
  }

  const device = await queryOne("SELECT id FROM devices WHERE id = ?", [deviceId]);
  if (!device) {
    return NextResponse.json({ error: "Device not found" }, { status: 404 });
  }

  // Check for existing pending request
  const existing = await queryOne(
    "SELECT id FROM diagnostic_bundles WHERE device_id = ? AND status = 'pending'",
    [deviceId]
  );
  if (existing) {
    return NextResponse.json({ error: "A diagnostic request is already pending for this device" }, { status: 409 });
  }

  const requestId = `diag_${randomBytes(16).toString("hex")}`;
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  await execute(
    `INSERT INTO diagnostic_bundles (device_id, requested_by, request_id, status, created_at, expires_at)
     VALUES (?, ?, ?, 'pending', ?, ?)`,
    [deviceId, user.email, requestId, now, expiresAt]
  );

  // Flag the device so it picks up the request on next poll
  await execute(
    "UPDATE devices SET diagnostic_requested = ? WHERE id = ?",
    [requestId, deviceId]
  );

  return NextResponse.json({ ok: true, requestId });
}
