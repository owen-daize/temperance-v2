import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { queryOne, queryAll } from "@/lib/db";

/**
 * List all devices across all users (admin view).
 */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const userRow = await queryOne("SELECT role FROM users WHERE id = ?", [user.id]);
  const role = String(userRow?.role ?? "");
  if (role !== "admin" && role !== "owner") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const devices = await queryAll(`
    SELECT d.id, d.name, d.last_seen, d.created_at, d.app_type,
           d.shutdown_requested, d.diagnostic_requested,
           u.id as user_id, u.email as user_email,
           (SELECT value FROM synced_settings WHERE device_id = d.id AND key = 'blocker_running' LIMIT 1) as blocker_running,
           (SELECT value FROM synced_settings WHERE device_id = d.id AND key = 'accountability_level' LIMIT 1) as accountability_level,
           (SELECT value FROM synced_settings WHERE device_id = d.id AND key = 'os_platform' LIMIT 1) as os_platform
    FROM devices d
    JOIN users u ON u.id = d.user_id
    ORDER BY d.last_seen DESC
  `);

  return NextResponse.json({
    devices: devices.map(d => ({
      id: Number(d.id),
      name: String(d.name),
      lastSeen: d.last_seen ? String(d.last_seen) : null,
      createdAt: String(d.created_at),
      appType: String(d.app_type ?? "temperance"),
      shutdownRequested: Number(d.shutdown_requested ?? 0) === 1,
      diagnosticRequested: d.diagnostic_requested ? String(d.diagnostic_requested) : null,
      userId: Number(d.user_id),
      userEmail: String(d.user_email),
      blockerRunning: String(d.blocker_running ?? "0") === "1",
      accountabilityLevel: String(d.accountability_level ?? "unsafe"),
      osPlatform: d.os_platform ? String(d.os_platform) : null,
    })),
  });
}
