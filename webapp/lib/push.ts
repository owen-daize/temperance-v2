/**
 * Temperance Web — Web Push notification utilities.
 *
 * Uses the web-push library with VAPID authentication to send
 * push notifications to registered browser subscriptions.
 */

// @ts-ignore — web-push has no type declarations
import webpush from "web-push";
import { queryAll, execute, queryOne } from "@/lib/db";

let _vapidConfigured = false;

function ensureVapid() {
  if (_vapidConfigured) return;
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:noreply@example.com";
  if (!publicKey || !privateKey) {
    throw new Error("VAPID keys not configured");
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  _vapidConfigured = true;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

/**
 * Send a push notification to all subscriptions for a given user.
 * Returns the number of successfully delivered notifications.
 * Automatically removes expired/invalid subscriptions (HTTP 410).
 */
export async function sendPushToUser(userId: number, payload: PushPayload): Promise<number> {
  ensureVapid();

  const subs = await queryAll(
    "SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?",
    [userId]
  );

  if (subs.length === 0) return 0;

  let delivered = 0;
  const now = new Date().toISOString();

  for (const sub of subs) {
    const subscription = {
      endpoint: String(sub.endpoint),
      keys: {
        p256dh: String(sub.p256dh),
        auth: String(sub.auth),
      },
    };

    try {
      await webpush.sendNotification(subscription, JSON.stringify(payload), {
        TTL: 86400,
        urgency: "high",
      });
      delivered++;
      // Update last_used timestamp
      await execute(
        "UPDATE push_subscriptions SET last_used = ? WHERE id = ?",
        [now, sub.id]
      ).catch(() => {});
    } catch (err: any) {
      if (err.statusCode === 410 || err.statusCode === 404) {
        // Subscription expired or invalid — remove it
        await execute("DELETE FROM push_subscriptions WHERE id = ?", [sub.id]).catch(() => {});
      }
      // Other errors (network issues, etc.) — skip but don't remove
    }
  }

  return delivered;
}

/**
 * Send a push notification to a user's accountability partner.
 * Looks up the partner relationship and sends to all their subscriptions.
 */
export async function sendPushToPartner(userId: number, payload: PushPayload): Promise<number> {
  // Find partner: the user we're sending about has partner_id set
  const user = await queryOne("SELECT partner_id FROM users WHERE id = ?", [userId]);
  if (!user?.partner_id) return 0;

  return sendPushToUser(Number(user.partner_id), payload);
}

/**
 * Send push to both the user and their partner (mirrors email behavior).
 */
export async function sendPushToAll(userId: number, payload: PushPayload): Promise<number> {
  const [userCount, partnerCount] = await Promise.all([
    sendPushToUser(userId, payload),
    sendPushToPartner(userId, payload),
  ]);
  return userCount + partnerCount;
}

/**
 * Test if push delivery works for a user's partner (silent test push).
 */
export async function testPushToPartner(userId: number): Promise<{ works: boolean; subscriptionCount: number }> {
  const user = await queryOne("SELECT partner_id FROM users WHERE id = ?", [userId]);
  if (!user?.partner_id) return { works: false, subscriptionCount: 0 };

  const subs = await queryAll(
    "SELECT id FROM push_subscriptions WHERE user_id = ?",
    [Number(user.partner_id)]
  );

  if (subs.length === 0) return { works: false, subscriptionCount: 0 };

  // Try sending a silent notification with TTL=0 (expires immediately if not delivered)
  try {
    ensureVapid();
    const sub = await queryOne(
      "SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ? LIMIT 1",
      [Number(user.partner_id)]
    );
    if (!sub) return { works: false, subscriptionCount: subs.length };

    await webpush.sendNotification(
      { endpoint: String(sub.endpoint), keys: { p256dh: String(sub.p256dh), auth: String(sub.auth) } },
      JSON.stringify({ title: "System Check", body: "Notification pipeline is healthy.", tag: "health-check" }),
      { TTL: 0 }
    );
    return { works: true, subscriptionCount: subs.length };
  } catch {
    return { works: false, subscriptionCount: subs.length };
  }
}
