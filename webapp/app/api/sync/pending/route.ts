import { NextRequest, NextResponse } from "next/server";
import { queryOne, execute } from "@/lib/db";

/**
 * Lightweight endpoint the device polls to check if a sync was requested.
 * Returns { sync: true } and clears the flag, or { sync: false }.
 */
export async function GET(req: NextRequest) {
  const apiKey = req.nextUrl.searchParams.get("key");
  if (!apiKey) return NextResponse.json({ sync: false });

  const device = await queryOne(
    "SELECT id, sync_requested FROM devices WHERE api_key = ?",
    [apiKey]
  );
  if (!device) return NextResponse.json({ sync: false });

  if (Number(device.sync_requested) === 1) {
    await execute("UPDATE devices SET sync_requested = 0 WHERE id = ?", [Number(device.id)]);
    return NextResponse.json({ sync: true });
  }

  return NextResponse.json({ sync: false });
}
