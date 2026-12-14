import { NextRequest, NextResponse } from "next/server";
import { queryOne, execute } from "@/lib/db";

/**
 * Daemon reports that the user denied a diagnostic request.
 * Auth: device API key via x-api-key header.
 */
export async function POST(req: NextRequest) {
  const apiKey = req.headers.get("x-api-key");
  if (!apiKey) {
    return NextResponse.json({ error: "API key required" }, { status: 401 });
  }

  const device = await queryOne(
    "SELECT id FROM devices WHERE api_key = ?",
    [apiKey]
  );
  if (!device) {
    return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const { requestId } = body;
  if (!requestId) {
    return NextResponse.json({ error: "requestId required" }, { status: 400 });
  }

  const diag = await queryOne(
    "SELECT id, device_id, status FROM diagnostic_bundles WHERE request_id = ?",
    [requestId]
  );
  if (!diag) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (Number(diag.device_id) !== Number(device.id)) {
    return NextResponse.json({ error: "Request does not belong to this device" }, { status: 403 });
  }

  const now = new Date().toISOString();
  await execute(
    "UPDATE diagnostic_bundles SET status = 'denied', uploaded_at = ? WHERE request_id = ? AND status = 'pending'",
    [now, requestId]
  );

  // Clear device flag if still set
  await execute(
    "UPDATE devices SET diagnostic_requested = NULL WHERE id = ? AND diagnostic_requested = ?",
    [Number(device.id), requestId]
  );

  return NextResponse.json({ ok: true });
}
