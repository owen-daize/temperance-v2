import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { queryOne, execute } from "@/lib/db";
import { sendImmediateAlertEmail } from "@/lib/email";

export const dynamic = "force-dynamic";

/**
 * POST /api/partner/offer
 *
 * Allows ANY signed-in user — even if they already have their own
 * accountability partner — to offer to become someone else's accountability partner.
 *
 * Inserts a pending invite with `direction = 'offer_to_partner'` where:
 *   - `from_user` is the person offering to BE the partner
 *   - `to_email` is the person who will be monitored if they accept
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const email = String(body?.email || "").trim().toLowerCase();
    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Valid email required" }, { status: 400 });
    }
    if (email === user.email.toLowerCase()) {
      return NextResponse.json({ error: "Cannot offer to partner with yourself" }, { status: 400 });
    }

    const existing = await queryOne(
      `SELECT id FROM partner_invites
       WHERE from_user = ? AND LOWER(to_email) = ? AND status = 'pending' AND direction = 'offer_to_partner'`,
      [user.id, email]
    );
    if (existing) {
      return NextResponse.json(
        { error: "You already have a pending offer to this person" },
        { status: 409 }
      );
    }

    const now = new Date().toISOString();
    await execute(
      `INSERT INTO partner_invites (from_user, to_email, status, direction, created_at)
       VALUES (?, ?, 'pending', 'offer_to_partner', ?)`,
      [user.id, email, now]
    );

    try {
      await sendImmediateAlertEmail(email, {
        subject: `${user.email} offered to be your accountability partner`,
        headline: "Accountability Partner Offer",
        detail: `${user.email} offered to become your accountability partner on Temperance. Sign in and open the Partner & Notifications tab on your dashboard to accept or decline.`,
        severity: "info",
      });
    } catch (e) {
      console.warn("Failed to email partner offer:", e);
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("POST /api/partner/offer error:", err);
    return NextResponse.json({ error: err?.message || "Failed" }, { status: 500 });
  }
}
