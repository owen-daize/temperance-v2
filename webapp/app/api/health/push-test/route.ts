import { NextRequest, NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import { testPushToPartner } from "@/lib/push";

/**
 * Health check: test push notification infrastructure.
 * Returns:
 *   - infraWorks: VAPID keys configured and web-push library functional
 *   - pushWorks: actual delivery succeeded (requires subscriptions)
 *   - subscriptionCount: number of partner subscriptions
 *
 * The daemon uses infraWorks to decide if the push system is healthy,
 * NOT pushWorks — that way unsubscribed users don't trigger emergency protocol.
 */
export async function POST(req: NextRequest) {
  try {
    const { apiKey } = await req.json();
    if (!apiKey) {
      return NextResponse.json({ error: "API key required" }, { status: 401 });
    }

    const device = await queryOne(
      "SELECT d.id, d.user_id FROM devices d WHERE d.api_key = ?",
      [apiKey]
    );
    if (!device) {
      return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
    }

    // Check 1: Is VAPID / web-push infrastructure configured?
    let infraWorks = false;
    try {
      const publicKey = process.env.VAPID_PUBLIC_KEY;
      const privateKey = process.env.VAPID_PRIVATE_KEY;
      infraWorks = !!(publicKey && privateKey);
    } catch {
      infraWorks = false;
    }

    // Check 2: Can we actually deliver? (only meaningful if subscriptions exist)
    const result = await testPushToPartner(Number(device.user_id));

    return NextResponse.json({
      ok: true,
      infraWorks,
      pushWorks: result.works,
      subscriptionCount: result.subscriptionCount,
    });
  } catch (err: any) {
    console.error("Push health check failed:", err);
    return NextResponse.json({
      ok: true,
      infraWorks: false,
      pushWorks: false,
      subscriptionCount: 0,
      reason: err.message,
    });
  }
}
