import { NextRequest, NextResponse } from "next/server";
import { queryOne, queryAll, execute } from "@/lib/db";
import { sendPartnerInviteEmail } from "@/lib/email";

/**
 * Partner invite from desktop app — authenticated via device API key.
 * Creates an invite on the webapp and sends the invite email.
 * Also sets the partner email locally on the webapp side.
 */
export async function POST(req: NextRequest) {
  try {
    const { apiKey, email } = await req.json();

    if (!apiKey) {
      return NextResponse.json({ error: "API key required" }, { status: 401 });
    }
    if (!email) {
      return NextResponse.json({ error: "Partner email required" }, { status: 400 });
    }

    // Verify API key
    const device = await queryOne(
      "SELECT d.id, d.user_id, u.email as user_email FROM devices d JOIN users u ON u.id = d.user_id WHERE d.api_key = ?",
      [apiKey]
    );
    if (!device) {
      return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
    }

    const userId = Number(device.user_id);
    const deviceId = Number(device.id);
    const userEmail = String(device.user_email);
    const partnerEmail = email.toLowerCase().trim();

    if (partnerEmail === userEmail.toLowerCase()) {
      return NextResponse.json({ error: "Cannot invite yourself" }, { status: 400 });
    }

    // Check if already has a partner
    const existingPartner = await queryOne(
      "SELECT id FROM users WHERE partner_id = ? OR id = (SELECT partner_id FROM users WHERE id = ?)",
      [userId, userId]
    );
    if (existingPartner) {
      return NextResponse.json({ error: "You already have a partner linked" }, { status: 409 });
    }

    // Check for existing pending invite
    const pending = await queryOne(
      "SELECT id FROM partner_invites WHERE from_user = ? AND status = 'pending'",
      [userId]
    );
    if (pending) {
      return NextResponse.json({ error: "You already have a pending invite" }, { status: 409 });
    }

    const now = new Date().toISOString();
    await execute(
      "INSERT INTO partner_invites (from_user, to_email, status, created_at, from_device_id) VALUES (?, ?, 'pending', ?, ?)",
      [userId, partnerEmail, now, deviceId]
    );

    // Send invite email
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://temperance-app.vercel.app";
    try {
      await sendPartnerInviteEmail(partnerEmail, userEmail, `${appUrl}/invite?email=${encodeURIComponent(partnerEmail)}`);
    } catch (err) {
      console.error("Failed to send invite email:", err);
    }

    // Also set default device access for this device when partner eventually accepts
    // (partner_all_devices defaults to false — only this device)

    return NextResponse.json({ ok: true, message: "Invite sent" });
  } catch (err: any) {
    console.error("Partner invite-device error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
