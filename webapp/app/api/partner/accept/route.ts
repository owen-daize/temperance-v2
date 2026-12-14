import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, createToken } from "@/lib/auth";
import { queryOne, execute } from "@/lib/db";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const inviteId = body?.inviteId ?? body?.invite_id;
  if (!inviteId) return NextResponse.json({ error: "Invite ID required" }, { status: 400 });

  // Verify this invite is addressed to the current user
  const invite = await queryOne(
    `SELECT id, from_user, to_email, from_device_id, COALESCE(direction, 'request_partner') as direction
     FROM partner_invites WHERE id = ? AND status = 'pending'`,
    [inviteId]
  );
  if (!invite) {
    return NextResponse.json({ error: "Invite not found or already resolved" }, { status: 404 });
  }
  if (String(invite.to_email).toLowerCase() !== user.email.toLowerCase()) {
    return NextResponse.json({ error: "This invite is not for you" }, { status: 403 });
  }

  const fromUserId = Number(invite.from_user);
  const fromDeviceId = invite.from_device_id ? Number(invite.from_device_id) : null;
  const direction = String(invite.direction || "request_partner");
  const now = new Date().toISOString();

  if (direction === "offer_to_partner") {
    // `from_user` offered to BE the partner for `user` (the acceptor)
    await execute("UPDATE users SET partner_id = ? WHERE id = ?", [fromUserId, user.id]);
    await execute(
      "INSERT OR IGNORE INTO partner_links (user_id, partner_id, created_at) VALUES (?, ?, ?)",
      [user.id, fromUserId, now]
    );
    await execute(
      "UPDATE partner_invites SET status = 'accepted', resolved_at = ? WHERE id = ?",
      [now, inviteId]
    );
    return NextResponse.json({ ok: true, switchedToPartner: false, linkedPartnerId: fromUserId });
  }

  // Standard `request_partner`: `from_user` asked `user` to BE their partner.
  // Works seamlessly even if `user` ALSO already has their own partner!
  await execute("UPDATE users SET partner_id = ? WHERE id = ?", [user.id, fromUserId]);
  await execute(
    "INSERT OR IGNORE INTO partner_links (user_id, partner_id, created_at) VALUES (?, ?, ?)",
    [fromUserId, user.id, now]
  );
  await execute(
    "UPDATE partner_invites SET status = 'accepted', resolved_at = ? WHERE id = ?",
    [now, inviteId]
  );

  if (fromDeviceId) {
    await execute("DELETE FROM synced_settings WHERE user_id = ? AND key = 'partner_all_devices'", [fromUserId]);
    await execute(
      "INSERT INTO synced_settings (user_id, device_id, key, value, updated_at) VALUES (?, NULL, 'partner_all_devices', '0', ?)",
      [fromUserId, now]
    );
    await execute(
      "INSERT OR IGNORE INTO device_access (partner_id, device_id, granted_at) VALUES (?, ?, ?)",
      [user.id, fromDeviceId, now]
    );
  } else {
    await execute("DELETE FROM synced_settings WHERE user_id = ? AND key = 'partner_all_devices'", [fromUserId]);
    await execute(
      "INSERT INTO synced_settings (user_id, device_id, key, value, updated_at) VALUES (?, NULL, 'partner_all_devices', '1', ?)",
      [fromUserId, now]
    );
  }

  // Switch active view to partner view (preserving user's own partner_id in DB)
  const myRow = await queryOne("SELECT partner_id FROM users WHERE id = ?", [user.id]);
  const token = createToken({
    id: user.id,
    email: user.email,
    role: "partner",
    partner_id: myRow?.partner_id ? Number(myRow.partner_id) : null,
  });

  const cookieStore = await cookies();
  cookieStore.set("temperance-token", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60,
    path: "/",
  });

  return NextResponse.json({ ok: true, switchedToPartner: true });
}
