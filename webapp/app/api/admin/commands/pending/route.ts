import { NextRequest, NextResponse } from "next/server";
import { queryOne, execute } from "@/lib/db";

/**
 * Unified command poll — daemon checks this every 10s for pending admin commands.
 * Returns any pending diagnostic request and clears consumed flags atomically.
 * Auth: device API key via query param.
 */
export async function GET(req: NextRequest) {
  const apiKey = req.nextUrl.searchParams.get("key");
  if (!apiKey) return NextResponse.json({ shutdown: false, diagnostic: null });

  const device = await queryOne(
    "SELECT id, shutdown_requested, diagnostic_requested FROM devices WHERE api_key = ?",
    [apiKey]
  );
  if (!device) return NextResponse.json({ shutdown: false, diagnostic: null });

  const deviceId = Number(device.id);
  const result: { shutdown: boolean; diagnostic: object | null } = {
    shutdown: false,
    diagnostic: null,
  };

  // Check shutdown
  if (Number(device.shutdown_requested) === 1) {
    await execute("UPDATE devices SET shutdown_requested = 0 WHERE id = ?", [deviceId]);
    result.shutdown = true;
  }

  // Check diagnostic request
  const diagId = device.diagnostic_requested ? String(device.diagnostic_requested) : null;
  if (diagId) {
    const diag = await queryOne(
      "SELECT request_id, requested_by, created_at FROM diagnostic_bundles WHERE request_id = ? AND status = 'pending'",
      [diagId]
    );
    if (diag) {
      result.diagnostic = {
        request_id: String(diag.request_id),
        requested_by: String(diag.requested_by),
        requested_at: String(diag.created_at),
      };
    }
    // Clear the flag — daemon got the message
    await execute("UPDATE devices SET diagnostic_requested = NULL WHERE id = ?", [deviceId]);
  }

  return NextResponse.json(result);
}
