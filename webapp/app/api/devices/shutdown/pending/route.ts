import { NextRequest, NextResponse } from "next/server";
import { queryOne, execute } from "@/lib/db";

/**
 * Lightweight endpoint the device polls to check if a remote shutdown was requested.
 * Returns { shutdown: true } and clears the flag, or { shutdown: false }.
 * Mirrors the sync/pending pattern.
 */
export async function GET(req: NextRequest) {
  const apiKey = req.nextUrl.searchParams.get("key");
  if (!apiKey) return NextResponse.json({ shutdown: false });

  const device = await queryOne(
    "SELECT id, shutdown_requested FROM devices WHERE api_key = ?",
    [apiKey]
  );
  if (!device) return NextResponse.json({ shutdown: false });

  if (Number(device.shutdown_requested) === 1) {
    await execute(
      "UPDATE devices SET shutdown_requested = 0 WHERE id = ?",
      [Number(device.id)]
    );
    return NextResponse.json({ shutdown: true });
  }

  return NextResponse.json({ shutdown: false });
}
