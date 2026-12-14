import { NextRequest, NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import { apiKeyFromRequest } from "@/lib/auth";

/**
 * Check if the user's partner invite has been accepted.
 * Authenticated via device API key (query `apiKey` or `x-api-key` header).
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const apiKey = apiKeyFromRequest(req, searchParams.get("apiKey"));

  if (!apiKey) {
    return NextResponse.json({ error: "API key required" }, { status: 401 });
  }

  const device = await queryOne(
    "SELECT d.user_id FROM devices d WHERE d.api_key = ?",
    [apiKey]
  );
  if (!device) {
    return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
  }

  const userId = Number(device.user_id);

  // A partner relationship can be stored in either direction.
  const user = await queryOne("SELECT partner_id FROM users WHERE id = ?", [userId]);
  let partnerEmail: string | null = null;
  if (user?.partner_id != null) {
    const p = await queryOne("SELECT email FROM users WHERE id = ?", [Number(user.partner_id)]);
    if (p) partnerEmail = String(p.email);
  } else {
    const reverse = await queryOne("SELECT email FROM users WHERE partner_id = ?", [userId]);
    if (reverse) partnerEmail = String(reverse.email);
  }
  const linked = partnerEmail != null;

  // Flat `linked` for Temperance; nested `partner` object for Dominion.
  return NextResponse.json({
    linked,
    partner: { linked, email: partnerEmail },
  });
}
