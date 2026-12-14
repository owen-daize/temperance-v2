import { NextRequest, NextResponse } from "next/server";
import { queryOne, queryAll, execute } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

/**
 * Maintenance window management.
 *
 * GET — Check if a maintenance window is currently active (device API key auth)
 * POST — Create a new maintenance window (authenticated user only)
 */
export async function GET(req: NextRequest) {
  try {
    const apiKey = req.nextUrl.searchParams.get("apiKey");
    if (!apiKey) {
      return NextResponse.json({ error: "API key required" }, { status: 401 });
    }

    const device = await queryOne(
      "SELECT d.id FROM devices d WHERE d.api_key = ?",
      [apiKey]
    );
    if (!device) {
      return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
    }

    const now = new Date().toISOString();
    const active = await queryOne(
      "SELECT id, reason, start_time, end_time, notified_at FROM maintenance_windows WHERE start_time <= ? AND end_time >= ? ORDER BY created_at DESC LIMIT 1",
      [now, now]
    );

    if (active) {
      return NextResponse.json({
        maintenance: true,
        reason: active.reason,
        start: active.start_time,
        end: active.end_time,
        notifiedAt: active.notified_at,
      });
    }

    return NextResponse.json({ maintenance: false });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { startTime, endTime, reason } = await req.json();
    if (!startTime || !endTime || !reason) {
      return NextResponse.json({ error: "startTime, endTime, and reason required" }, { status: 400 });
    }

    const now = new Date().toISOString();

    await execute(
      "INSERT INTO maintenance_windows (created_by, start_time, end_time, reason, notified_at, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      [user.id, startTime, endTime, reason, now, now]
    );

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
