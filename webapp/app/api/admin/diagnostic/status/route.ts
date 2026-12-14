import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { queryOne } from "@/lib/db";

/**
 * Admin checks the status of a diagnostic request.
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
    "SELECT status, requested_by, created_at, uploaded_at, expires_at FROM diagnostic_bundles WHERE request_id = ?",
    [requestId]
  );
  if (!diag) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Check if expired
  const expiresAt = new Date(String(diag.expires_at));
  const status = expiresAt < new Date() ? "expired" : String(diag.status);

  return NextResponse.json({
    status,
    requestedBy: String(diag.requested_by),
    createdAt: String(diag.created_at),
    uploadedAt: diag.uploaded_at ? String(diag.uploaded_at) : null,
    expiresAt: String(diag.expires_at),
  });
}
