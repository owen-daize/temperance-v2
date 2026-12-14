import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { execute } from "@/lib/db";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { preference } = await req.json();
  if (preference !== "user" && preference !== "partner") {
    return NextResponse.json({ error: "Invalid preference" }, { status: 400 });
  }

  const now = new Date().toISOString();

  // Upsert the preferred_dashboard setting (user-level, no device)
  // SQLite NULL uniqueness means ON CONFLICT won't trigger for device_id=NULL, so delete+insert
  await execute(
    "DELETE FROM synced_settings WHERE user_id = ? AND device_id IS NULL AND key = 'preferred_dashboard'",
    [user.id]
  );
  await execute(
    "INSERT INTO synced_settings (user_id, device_id, key, value, updated_at) VALUES (?, NULL, 'preferred_dashboard', ?, ?)",
    [user.id, preference, now]
  );

  return NextResponse.json({ ok: true });
}
