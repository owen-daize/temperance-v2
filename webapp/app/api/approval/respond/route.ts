import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, getPartnerFor } from "@/lib/auth";
import { queryOne, execute } from "@/lib/db";
import { sendApprovalResultEmail } from "@/lib/email";

// POST: approve or deny a request
export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    if (user.role !== "partner") {
      return NextResponse.json({ error: "Only partners can respond to requests" }, { status: 403 });
    }

    const { requestId, action } = await req.json();
    if (!requestId || !["approve", "deny"].includes(action)) {
      return NextResponse.json({ error: "Request ID and action (approve/deny) required" }, { status: 400 });
    }

    const request = await queryOne(
      "SELECT ar.*, u.email as user_email FROM approval_requests ar JOIN users u ON u.id = ar.user_id WHERE ar.id = ? AND ar.status = 'pending'",
      [requestId]
    );
    if (!request) {
      return NextResponse.json({ error: "Request not found or already resolved" }, { status: 404 });
    }

    // Verify this partner is linked to the requesting user
    const partner = await getPartnerFor(user.id);
    if (!partner || partner.id !== Number(request.user_id)) {
      return NextResponse.json({ error: "You are not the partner for this user" }, { status: 403 });
    }

    const now = new Date().toISOString();
    const newStatus = action === "approve" ? "approved" : "denied";

    await execute(
      "UPDATE approval_requests SET status = ?, resolved_at = ?, resolved_by = ? WHERE id = ?",
      [newStatus, now, user.id, requestId]
    );

    // Email the user about the result
    await sendApprovalResultEmail(
      String(request.user_email),
      String(request.request_type),
      action === "approve",
      user.email
    );

    return NextResponse.json({ ok: true, status: newStatus });
  } catch (err: any) {
    console.error("Approval respond error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
