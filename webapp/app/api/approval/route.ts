import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, getPartnerFor, apiKeyFromRequest } from "@/lib/auth";
import { queryAll, execute } from "@/lib/db";
import { sendApprovalRequestEmail, sendApprovalRequestNoticeToUser } from "@/lib/email";

// POST: create a new approval request (from desktop app or webapp)
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    // Field aliases: Temperance uses { apiKey, requestType, details };
    // Dominion uses { type, description, payload } + `x-api-key` header.
    const apiKey = apiKeyFromRequest(req, body.apiKey);
    const requestType = body.requestType || body.type;
    const deviceId = body.deviceId;
    // Persist details as JSON so downstream (poll/local_id, dashboard) can read
    // both the human description and any structured payload.
    const details =
      body.details ??
      (body.description != null || body.payload != null
        ? JSON.stringify({ description: body.description ?? "", ...(body.payload || {}) })
        : null);

    let userId: number;
    let userEmail: string;

    if (apiKey) {
      // Request from desktop app via API key
      const { queryOne } = await import("@/lib/db");
      const device = await queryOne("SELECT d.id, d.user_id, u.email FROM devices d JOIN users u ON u.id = d.user_id WHERE d.api_key = ?", [apiKey]);
      if (!device) {
        return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
      }
      userId = Number(device.user_id);
      userEmail = String(device.email);
    } else {
      // Request from webapp
      const user = await getCurrentUser();
      if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      userId = user.id;
      userEmail = user.email;
    }

    if (!requestType) {
      return NextResponse.json({ error: "Request type required" }, { status: 400 });
    }

    const now = new Date().toISOString();
    const result = await execute(
      "INSERT INTO approval_requests (user_id, device_id, request_type, details, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)",
      [userId, deviceId || null, requestType, details || null, now]
    );

    const requestId = Number(result.lastInsertRowid);

    // Notify partner via email — only if partnership is accepted (partner_id linked)
    const { queryOne: qOne } = await import("@/lib/db");
    const userRow = await qOne("SELECT partner_id FROM users WHERE id = ?", [userId]);
    const hasAcceptedPartner = userRow?.partner_id != null;
    const partner = hasAcceptedPartner ? await getPartnerFor(userId) : null;
    if (partner) {
      await sendApprovalRequestEmail(partner.email, userEmail, requestType, details || "No additional details.");
    }

    // Notify user that request was sent
    await sendApprovalRequestNoticeToUser(userEmail, requestType, details || "No additional details.");

    // `id` alias for Dominion's client (reads result["id"]).
    return NextResponse.json({ ok: true, requestId, id: requestId });
  } catch (err: any) {
    console.error("Approval request error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}

// GET: list approval requests (partner sees requests for their linked user)
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const partner = await getPartnerFor(user.id);

    let requests;
    if (user.role === "partner" && partner) {
      // Partner sees requests from their linked user
      requests = await queryAll(
        "SELECT ar.*, u.email as user_email FROM approval_requests ar JOIN users u ON u.id = ar.user_id WHERE ar.user_id = ? ORDER BY ar.created_at DESC LIMIT 50",
        [partner.id]
      );
    } else {
      // User sees their own requests
      requests = await queryAll(
        "SELECT ar.*, u.email as user_email FROM approval_requests ar JOIN users u ON u.id = ar.user_id WHERE ar.user_id = ? ORDER BY ar.created_at DESC LIMIT 50",
        [user.id]
      );
    }

    return NextResponse.json({
      requests: requests.map(r => ({
        id: Number(r.id),
        user_email: String(r.user_email),
        request_type: String(r.request_type),
        details: r.details ? String(r.details) : null,
        status: String(r.status),
        created_at: String(r.created_at),
        resolved_at: r.resolved_at ? String(r.resolved_at) : null,
      })),
      canRespond: user.role === "partner",
    });
  } catch (err: any) {
    console.error("List approvals error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
