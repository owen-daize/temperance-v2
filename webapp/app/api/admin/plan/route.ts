import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { queryOne, execute } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/plan
 *
 * Minimal admin operation for Temperance v2:
 * Toggle a user's Managed Gemini access (paid plan / fallback) without ever
 * accessing their activity logs or daily reports.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

    const roleRow = await queryOne("SELECT role FROM users WHERE id = ?", [user.id]);
    const role = String(roleRow?.role ?? "");
    if (role !== "admin" && role !== "owner") {
      return NextResponse.json({ error: "Admin access required" }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const targetUserId = Number(body?.userId || 0);
    const managedEnabled = Boolean(body?.managedEnabled);
    if (!targetUserId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const now = new Date().toISOString();
    await execute(
      `INSERT INTO ai_user_settings (user_id, ai_tier, managed_fallback_enabled, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         managed_fallback_enabled = excluded.managed_fallback_enabled,
         ai_tier = CASE WHEN excluded.managed_fallback_enabled = 0 AND ai_tier = 'managed' THEN 'byok' ELSE ai_tier END,
         updated_at = excluded.updated_at`,
      [targetUserId, managedEnabled ? "managed" : "byok", managedEnabled ? 1 : 0, now]
    );

    return NextResponse.json({ ok: true, userId: targetUserId, managedEnabled });
  } catch (err: any) {
    console.error("POST /api/admin/plan error:", err);
    return NextResponse.json({ error: err?.message || "Failed" }, { status: 500 });
  }
}
