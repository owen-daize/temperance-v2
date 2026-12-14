import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { queryAll, queryOne, execute } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { subscription, deviceName } = await req.json();
    if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
      return NextResponse.json({ error: "Invalid subscription object" }, { status: 400 });
    }

    // Upsert — if endpoint already exists, update keys
    const existing = await queryOne(
      "SELECT id FROM push_subscriptions WHERE endpoint = ?",
      [subscription.endpoint]
    );

    if (existing) {
      await execute(
        "UPDATE push_subscriptions SET p256dh = ?, auth = ?, device_name = ?, user_id = ? WHERE id = ?",
        [subscription.keys.p256dh, subscription.keys.auth, deviceName || "Unknown Device", user.id, existing.id]
      );
    } else {
      await execute(
        "INSERT INTO push_subscriptions (user_id, device_name, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        [user.id, deviceName || "Unknown Device", subscription.endpoint, subscription.keys.p256dh, subscription.keys.auth, new Date().toISOString()]
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("Push subscribe error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const subs = await queryAll(
      "SELECT id, device_name, created_at, last_used FROM push_subscriptions WHERE user_id = ? ORDER BY created_at DESC",
      [user.id]
    );

    return NextResponse.json({ subscriptions: subs });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { id } = await req.json();
    if (!id) {
      return NextResponse.json({ error: "Subscription id required" }, { status: 400 });
    }

    await execute(
      "DELETE FROM push_subscriptions WHERE id = ? AND user_id = ?",
      [id, user.id]
    );

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
