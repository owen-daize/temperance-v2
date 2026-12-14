import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { queryOne, execute } from "@/lib/db";

/**
 * Admin views an uploaded diagnostic bundle.
 * Only the admin who requested it can view it. Expired bundles are deleted.
 */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const userRow = await queryOne("SELECT role FROM users WHERE id = ?", [user.id]);
  const role = String(userRow?.role ?? "");
  if (!userRow || (role !== "admin" && role !== "owner")) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const requestId = req.nextUrl.searchParams.get("requestId");
  if (!requestId) {
    return NextResponse.json({ error: "requestId required" }, { status: 400 });
  }

  const diag = await queryOne(
    "SELECT * FROM diagnostic_bundles WHERE request_id = ?",
    [requestId]
  );
  if (!diag) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Only the requesting admin can view
  if (String(diag.requested_by) !== user.email) {
    return NextResponse.json({ error: "You did not request this diagnostic" }, { status: 403 });
  }

  // Check expiry
  const expiresAt = new Date(String(diag.expires_at));
  if (expiresAt < new Date()) {
    await execute(
      "UPDATE diagnostic_bundles SET bundle_data = NULL, status = 'expired' WHERE request_id = ?",
      [requestId]
    );
    return NextResponse.json({ error: "Diagnostic bundle has expired" }, { status: 410 });
  }

  if (String(diag.status) !== "uploaded" || !diag.bundle_data) {
    return NextResponse.json({
      error: `Bundle not available (status: ${diag.status})`,
    }, { status: 404 });
  }

  return NextResponse.json({
    bundle: String(diag.bundle_data),
    requestId: String(diag.request_id),
    deviceId: Number(diag.device_id),
    uploadedAt: String(diag.uploaded_at),
    expiresAt: String(diag.expires_at),
  });
}
