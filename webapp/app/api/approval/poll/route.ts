import { NextRequest, NextResponse } from "next/server";
import { queryOne, queryAll, execute } from "@/lib/db";
import { apiKeyFromRequest } from "@/lib/auth";

/**
 * Poll for resolved approval requests that haven't been applied yet.
 * Called by the desktop daemon to check for partner decisions.
 * API key via query `apiKey` or `x-api-key` header (Dominion).
 */
export async function GET(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams;
    const apiKey = apiKeyFromRequest(req, searchParams.get("apiKey"));

    if (!apiKey) {
      return NextResponse.json({ error: "apiKey required" }, { status: 400 });
    }

    const device = await queryOne(
      "SELECT d.id, d.user_id FROM devices d WHERE d.api_key = ?",
      [apiKey]
    );
    if (!device) {
      return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
    }

    const userId = Number(device.user_id);

    // Get all resolved requests that haven't been marked as applied
    const decisions = await queryAll(
      `SELECT id, status, request_type, details, resolved_at
       FROM approval_requests
       WHERE user_id = ? AND status IN ('approved', 'denied') AND applied = 0
       ORDER BY resolved_at ASC`,
      [userId]
    );

    const items = decisions.map((d) => {
      let localId = null;
      try {
        const parsed = d.details ? JSON.parse(String(d.details)) : {};
        localId = parsed.local_id ?? null;
      } catch {
        // details might not be JSON
      }
      return {
        id: Number(d.id),
        local_id: localId,
        status: String(d.status),
        request_type: String(d.request_type),
        details: d.details ? String(d.details) : null,
        resolved_at: d.resolved_at ? String(d.resolved_at) : null,
      };
    });

    // `decisions` for Temperance daemon; `approvals` alias for Dominion client.
    return NextResponse.json({ decisions: items, approvals: items });
  } catch (err: any) {
    console.error("Approval poll error:", err);
    return NextResponse.json(
      { error: err.message || "Internal error" },
      { status: 500 }
    );
  }
}

/**
 * POST: mark decisions as applied (called by daemon after applying)
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { appliedIds } = body;
    const apiKey = apiKeyFromRequest(req, body.apiKey);

    if (!apiKey) {
      return NextResponse.json({ error: "apiKey required" }, { status: 400 });
    }

    const device = await queryOne(
      "SELECT d.id, d.user_id FROM devices d WHERE d.api_key = ?",
      [apiKey]
    );
    if (!device) {
      return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
    }

    if (appliedIds && Array.isArray(appliedIds) && appliedIds.length > 0) {
      for (const id of appliedIds) {
        await execute(
          "UPDATE approval_requests SET applied = 1 WHERE id = ? AND user_id = ?",
          [id, Number(device.user_id)]
        );
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("Approval mark-applied error:", err);
    return NextResponse.json(
      { error: err.message || "Internal error" },
      { status: 500 }
    );
  }
}
