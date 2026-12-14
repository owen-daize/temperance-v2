import { NextRequest, NextResponse } from "next/server";
import { queryOne, execute } from "@/lib/db";

/**
 * Daemon uploads an approved diagnostic bundle.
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
  const { requestId, bundle } = body;
  if (!requestId || !bundle) {
    return NextResponse.json({ error: "requestId and bundle required" }, { status: 400 });
  }

  // Verify this request exists, belongs to this device, and is pending/approved
  const diag = await queryOne(
    "SELECT id, status, device_id FROM diagnostic_bundles WHERE request_id = ?",
    [requestId]
  );
  if (!diag) {
    return NextResponse.json({ error: "Diagnostic request not found" }, { status: 404 });
  }
  if (Number(diag.device_id) !== Number(device.id)) {
    return NextResponse.json({ error: "Request does not belong to this device" }, { status: 403 });
  }
  if (String(diag.status) !== "pending" && String(diag.status) !== "approved") {
    return NextResponse.json({ error: `Request is ${diag.status}, cannot upload` }, { status: 409 });
  }

  const now = new Date().toISOString();
  await execute(
    "UPDATE diagnostic_bundles SET bundle_data = ?, status = 'uploaded', uploaded_at = ? WHERE request_id = ?",
    [bundle, now, requestId]
  );

  return NextResponse.json({ ok: true });
}
