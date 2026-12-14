import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, getPartnerFor } from "@/lib/auth";
import { queryOne } from "@/lib/db";

/**
 * Check if the device has synced since `since` timestamp.
 * Used by the dashboard to know when fresh data is available after a sync request.
 */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ updated: false });

  let targetUserId = user.id;
  if (user.role === "partner") {
    const partner = await getPartnerFor(user.id);
    if (partner) targetUserId = partner.id;
  }

  const since = req.nextUrl.searchParams.get("since") || "";

  const device = await queryOne(
    "SELECT last_seen FROM devices WHERE user_id = ? ORDER BY last_seen DESC LIMIT 1",
    [targetUserId]
  );

  const updated = device?.last_seen ? String(device.last_seen) > since : false;
  return NextResponse.json({ updated });
}
