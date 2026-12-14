import { NextRequest, NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import { apiKeyFromRequest } from "@/lib/auth";

/**
 * Check approval request status — used by desktop app to poll.
 * API key via query `apiKey` or `x-api-key` header (Dominion).
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const requestId = searchParams.get("id");
    const apiKey = apiKeyFromRequest(req, searchParams.get("apiKey"));

    if (!requestId || !apiKey) {
      return NextResponse.json({ error: "id and apiKey required" }, { status: 400 });
    }

    // Verify API key
    const device = await queryOne(
      "SELECT d.user_id FROM devices d WHERE d.api_key = ?",
      [apiKey]
    );
    if (!device) {
      return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
    }

    const request = await queryOne(
      "SELECT id, status, request_type, resolved_at FROM approval_requests WHERE id = ? AND user_id = ?",
      [Number(requestId), Number(device.user_id)]
    );

    if (!request) {
      return NextResponse.json({ error: "Request not found" }, { status: 404 });
    }

    return NextResponse.json({
      id: Number(request.id),
      status: String(request.status),
      requestType: String(request.request_type),
      resolvedAt: request.resolved_at ? String(request.resolved_at) : null,
    });
  } catch (err: any) {
    console.error("Approval status error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
