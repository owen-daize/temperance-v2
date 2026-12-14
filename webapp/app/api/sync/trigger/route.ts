import { NextResponse } from "next/server";
import { getCurrentUser, getPartnerFor } from "@/lib/auth";
import { queryAll, execute } from "@/lib/db";

export async function POST() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Determine target user
  let targetUserId = user.id;
  if (user.role === "partner") {
    const partner = await getPartnerFor(user.id);
    if (partner) targetUserId = partner.id;
  }

  // Flag all devices to sync immediately
  const devices = await queryAll("SELECT id, api_key FROM devices WHERE user_id = ?", [targetUserId]);
  for (const device of devices) {
    await execute("UPDATE devices SET sync_requested = 1 WHERE id = ?", [Number(device.id)]);

    // Also trigger score recalculation
    try {
      const apiKey = String(device.api_key);
      await fetch(`${process.env.VERCEL_URL ? 'https://' + process.env.VERCEL_URL : 'http://localhost:3000'}/api/score`, {
        method: "POST",
        headers: { "x-api-key": apiKey },
      });
    } catch {}
  }

  return NextResponse.json({ ok: true, message: "Sync requested" });
}
