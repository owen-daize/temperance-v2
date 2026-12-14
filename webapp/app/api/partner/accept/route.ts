import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, createToken } from "@/lib/auth";
import { queryOne, execute } from "@/lib/db";
import { cookies } from "next/headers";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { inviteId } = await req.json();
  if (!inviteId) return NextResponse.json({ error: "Invite ID required" }, { status: 400 });

  // Verify this invite is addressed to the current user
  const invite = await queryOne(
    "SELECT id, from_user, to_email, from_device_id FROM partner_invites WHERE id = ? AND status = 'pending'",
    [inviteId]
  );
  if (!invite) return NextResponse.json({ error: "Invite not found or already resolved" }, { status: 404 });
  if (String(invite.to_email).toLowerCase() !== user.email.toLowerCase()) {
    return NextResponse.json({ error: "This invite is not for you" }, { status: 403 });
  }

  const fromUserId = Number(invite.from_user);
  const fromDeviceId = invite.from_device_id ? Number(invite.from_device_id) : null;
  const now = new Date().toISOString();

  // Link: set the monitored user's partner_id to this partner
  await execute("UPDATE users SET partner_id = ? WHERE id = ?", [user.id, fromUserId]);

  // Create partner_links entry (partner monitors user)
  await execute(
    "INSERT OR IGNORE INTO partner_links (user_id, partner_id, created_at) VALUES (?, ?, ?)",
    [fromUserId, user.id, now]
  );

  // Mark invite as accepted
  await execute(
    "UPDATE partner_invites SET status = 'accepted', resolved_at = ? WHERE id = ?",
    [now, inviteId]
  );

  if (fromDeviceId) {
    // Invite came from a specific device — only grant access to that device
    await execute("DELETE FROM synced_settings WHERE user_id = ? AND key = 'partner_all_devices'", [fromUserId]);
    await execute(
      "INSERT INTO synced_settings (user_id, device_id, key, value, updated_at) VALUES (?, NULL, 'partner_all_devices', '0', ?)",
      [fromUserId, now]
    );
    // Grant access to the specific device
    await execute(
      "INSERT OR IGNORE INTO device_access (partner_id, device_id, granted_at) VALUES (?, ?, ?)",
      [user.id, fromDeviceId, now]
    );
  } else {
    // Invite came from webapp — default to all devices
    await execute("DELETE FROM synced_settings WHERE user_id = ? AND key = 'partner_all_devices'", [fromUserId]);
    await execute(
      "INSERT INTO synced_settings (user_id, device_id, key, value, updated_at) VALUES (?, NULL, 'partner_all_devices', '1', ?)",
      [fromUserId, now]
    );
  }

  // Auto-switch the user to partner view by re-issuing the JWT
  const token = createToken({
    id: user.id,
    email: user.email,
    role: "partner",
    partner_id: fromUserId,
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
