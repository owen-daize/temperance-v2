import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { queryOne, queryAll, execute } from "@/lib/db";

/**
 * Admin user management.
 * GET: List all users (admin+) or just admins
 * POST: Promote/demote a user's role (owner only for admin management)
 */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const userRow = await queryOne("SELECT role FROM users WHERE id = ?", [user.id]);
  const role = String(userRow?.role ?? "");
  if (role !== "admin" && role !== "owner") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const filter = req.nextUrl.searchParams.get("filter");

  if (filter === "admins") {
    const admins = await queryAll(
      "SELECT id, email, role, created_at FROM users WHERE role IN ('admin', 'owner') ORDER BY role DESC, created_at"
    );
    return NextResponse.json({ admins: admins.map(r => ({ id: Number(r.id), email: String(r.email), role: String(r.role), createdAt: String(r.created_at) })) });
  }

  // All users with device counts
  const users = await queryAll(`
    SELECT u.id, u.email, u.role, u.created_at,
           COUNT(d.id) as device_count,
           MAX(d.last_seen) as last_device_seen
    FROM users u
    LEFT JOIN devices d ON d.user_id = u.id
    GROUP BY u.id
    ORDER BY u.created_at DESC
  `);

  return NextResponse.json({
    users: users.map(r => ({
      id: Number(r.id),
      email: String(r.email),
      role: String(r.role),
      createdAt: String(r.created_at),
      deviceCount: Number(r.device_count ?? 0),
      lastSeen: r.last_device_seen ? String(r.last_device_seen) : null,
    })),
  });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const userRow = await queryOne("SELECT role FROM users WHERE id = ?", [user.id]);
  const myRole = String(userRow?.role ?? "");
  if (myRole !== "owner") {
    return NextResponse.json({ error: "Only the owner can manage admin roles" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const { targetUserId, newRole } = body;

  if (!targetUserId || !newRole) {
    return NextResponse.json({ error: "targetUserId and newRole required" }, { status: 400 });
  }

  if (!["user", "admin", "partner"].includes(newRole)) {
    return NextResponse.json({ error: "Invalid role. Use 'admin', 'user', or 'partner'" }, { status: 400 });
  }

  // Can't change own role
  if (Number(targetUserId) === user.id) {
    return NextResponse.json({ error: "Cannot change your own role" }, { status: 400 });
  }

  // Can't promote to owner
  const target = await queryOne("SELECT id, role FROM users WHERE id = ?", [targetUserId]);
  if (!target) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  // Can't demote another owner
  if (String(target.role) === "owner") {
    return NextResponse.json({ error: "Cannot change another owner's role" }, { status: 403 });
  }

  await execute("UPDATE users SET role = ? WHERE id = ?", [newRole, targetUserId]);

  return NextResponse.json({ ok: true, message: `User role updated to ${newRole}` });
}
