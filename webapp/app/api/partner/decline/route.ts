import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { queryOne, execute } from "@/lib/db";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const inviteId = body?.inviteId ?? body?.invite_id;
  const invite = await queryOne(
    "SELECT id, to_email FROM partner_invites WHERE id = ? AND status = 'pending'",
    [inviteId]
  );
  if (!invite) return NextResponse.json({ error: "Invite not found" }, { status: 404 });
  if (String(invite.to_email).toLowerCase() !== user.email.toLowerCase()) {
    return NextResponse.json({ error: "This invite is not for you" }, { status: 403 });
  }

  await execute(
    "UPDATE partner_invites SET status = 'declined', resolved_at = ? WHERE id = ?",
    [new Date().toISOString(), inviteId]
  );

  return NextResponse.json({ ok: true });
}
