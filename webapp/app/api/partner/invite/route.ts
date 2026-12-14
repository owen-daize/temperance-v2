import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { queryOne, queryAll, execute } from "@/lib/db";
import { sendPartnerInviteEmail } from "@/lib/email";

// User sends a partner invite
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // Only disallow when currently in Partner View (owners/admins/users in personal view can invite)
  if (user.role === "partner") return NextResponse.json({ error: "Switch to Personal View to invite a partner" }, { status: 403 });

  const { email } = await req.json();
  if (!email) return NextResponse.json({ error: "Email required" }, { status: 400 });
  if (email.toLowerCase() === user.email.toLowerCase()) {
    return NextResponse.json({ error: "Cannot invite yourself" }, { status: 400 });
  }

  // Check if this user already has a partner
  const existing = await queryOne(
    "SELECT partner_id FROM users WHERE id = ? AND partner_id IS NOT NULL",
    [user.id]
  );
  if (existing) {
    return NextResponse.json({ error: "You already have a partner linked" }, { status: 409 });
  }

  // Check for existing pending invite
  const pending = await queryOne(
    "SELECT id FROM partner_invites WHERE from_user = ? AND status = 'pending'",
    [user.id]
  );
  if (pending) {
    return NextResponse.json({ error: "You already have a pending invite" }, { status: 409 });
  }

  const now = new Date().toISOString();
  await execute(
    "INSERT INTO partner_invites (from_user, to_email, status, created_at) VALUES (?, ?, 'pending', ?)",
    [user.id, email.toLowerCase(), now]
  );

  // Send invite email
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://temperance-app.vercel.app";
  try {
    await sendPartnerInviteEmail(email.toLowerCase(), user.email, `${appUrl}/invite?email=${encodeURIComponent(email.toLowerCase())}`);
  } catch (err) {
    console.error("Failed to send invite email:", err);
  }

  return NextResponse.json({ ok: true });
}

// Get pending invites (for the current user)
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Sent invites (if user role)
  const sent = await queryAll(
    "SELECT id, to_email, status, created_at FROM partner_invites WHERE from_user = ? ORDER BY created_at DESC",
    [user.id]
  );

  // Received invites (any role — dual-role accounts can always see incoming invites)
  const received = await queryAll(
    `SELECT pi.id, u.email as from_email, pi.status, pi.created_at
     FROM partner_invites pi JOIN users u ON u.id = pi.from_user
     WHERE pi.to_email = ? AND pi.status = 'pending' ORDER BY pi.created_at DESC`,
    [user.email.toLowerCase()]
  );

  return NextResponse.json({
    sent: sent.map(s => ({ id: Number(s.id), to_email: String(s.to_email), status: String(s.status), created_at: String(s.created_at) })),
    received: received.map(r => ({ id: Number(r.id), from_email: String(r.from_email), status: String(r.status), created_at: String(r.created_at) })),
  });
}
