import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { queryOne, queryAll, execute } from "@/lib/db";
import { sendPartnerRemovedEmail } from "@/lib/email";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: any = {};
  try { body = await req.json(); } catch { /* empty body OK for backward compat */ }

  // Determine who to unlink based on context (always verified against DB — never trust body.userId blindly!)
  let monitoredUserId: number | null = null;
  let partnerId: number | null = null;

  if (body.userId) {
    // Partner removing a specific monitored user — verify actual partnership link in DB
    const requestedId = Number(body.userId);
    const verifiedLink = await queryOne(
      `SELECT 1 FROM partner_links WHERE user_id = ? AND partner_id = ?
       UNION
       SELECT 1 FROM users WHERE id = ? AND partner_id = ?
       LIMIT 1`,
      [requestedId, user.id, requestedId, user.id]
    );
    if (!verifiedLink) {
      return NextResponse.json({ error: "No partnership link found for that user" }, { status: 403 });
    }
    monitoredUserId = requestedId;
    partnerId = user.id;
  } else if (body.partnerId) {
    // Monitored user removing a specific partner — verify actual partnership link in DB
    const requestedPid = Number(body.partnerId);
    const verifiedLink = await queryOne(
      `SELECT 1 FROM partner_links WHERE user_id = ? AND partner_id = ?
       UNION
       SELECT 1 FROM users WHERE id = ? AND partner_id = ?
       LIMIT 1`,
      [user.id, requestedPid, user.id, requestedPid]
    );
    if (!verifiedLink) {
      return NextResponse.json({ error: "No partnership link found for that partner" }, { status: 403 });
    }
    monitoredUserId = user.id;
    partnerId = requestedPid;
  } else if (user.role === "partner") {
    // Partner mode, no userId specified — find linked user via partner_links or legacy users.partner_id
    const link = await queryOne(
      `SELECT user_id FROM partner_links WHERE partner_id = ?
       UNION
       SELECT id as user_id FROM users WHERE partner_id = ?
       LIMIT 1`,
      [user.id, user.id]
    );
    if (link) {
      monitoredUserId = Number(link.user_id);
      partnerId = user.id;
    }
  } else {
    // User mode — look up actual linked partner from DB (JWT does not carry partner_id)
    const link = await queryOne(
      `SELECT partner_id FROM partner_links WHERE user_id = ?
       UNION
       SELECT partner_id FROM users WHERE id = ? AND partner_id IS NOT NULL
       LIMIT 1`,
      [user.id, user.id]
    );
    if (link?.partner_id) {
      monitoredUserId = user.id;
      partnerId = Number(link.partner_id);
    }
  }

  if (!monitoredUserId || !partnerId) {
    return NextResponse.json({ error: "No partner linked" }, { status: 404 });
  }

  const otherUser = await queryOne("SELECT email FROM users WHERE id = ?",
    [monitoredUserId === user.id ? partnerId : monitoredUserId]
  );
  const otherEmail = otherUser ? String(otherUser.email) : null;

  // Clear partner_id on the monitored user
  await execute("UPDATE users SET partner_id = NULL WHERE id = ? AND partner_id = ?", [monitoredUserId, partnerId]);

  // Remove from partner_links
  await execute("DELETE FROM partner_links WHERE user_id = ? AND partner_id = ?", [monitoredUserId, partnerId]);

  // Remove device access grants for this specific link
  await execute("DELETE FROM device_access WHERE partner_id = ?", [partnerId]);
  // Re-grant device_access for remaining links this partner has
  const remainingLinks = await queryAll("SELECT user_id FROM partner_links WHERE partner_id = ?", [partnerId]);
  for (const link of remainingLinks) {
    const devices = await queryAll("SELECT id FROM devices WHERE user_id = ?", [Number(link.user_id)]);
    for (const dev of devices) {
      await execute(
        "INSERT OR IGNORE INTO device_access (partner_id, device_id, granted_at) VALUES (?, ?, ?)",
        [partnerId, Number(dev.id), new Date().toISOString()]
      );
    }
  }

  // Remove partner_all_devices setting for the unlinked user
  await execute("DELETE FROM synced_settings WHERE user_id = ? AND key = 'partner_all_devices'", [monitoredUserId]);

  // Send notification emails
  try {
    if (otherEmail) {
      await sendPartnerRemovedEmail(otherEmail, user.email, user.email);
    }
    await sendPartnerRemovedEmail(user.email, otherEmail || "your partner", user.email);
  } catch (err) {
    console.error("Failed to send partner removal email:", err);
  }

  return NextResponse.json({ ok: true });
}
