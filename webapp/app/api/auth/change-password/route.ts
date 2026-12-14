import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, verifyPassword, hashPassword } from "@/lib/auth";
import { queryOne, execute } from "@/lib/db";

/**
 * Change the authenticated user's password.
 * Requires the current password for verification.
 */
export async function PUT(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { currentPassword, newPassword } = await req.json();

    if (!currentPassword || !newPassword) {
      return NextResponse.json({ error: "Current and new password required" }, { status: 400 });
    }

    if (newPassword.length < 8) {
      return NextResponse.json({ error: "New password must be at least 8 characters" }, { status: 400 });
    }

    // Verify current password
    const fullUser = await queryOne("SELECT password_hash FROM users WHERE id = ?", [user.id]);
    if (!fullUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const valid = await verifyPassword(currentPassword, String(fullUser.password_hash));
    if (!valid) {
      return NextResponse.json({ error: "Incorrect current password" }, { status: 403 });
    }

    // Hash and save new password
    const newHash = await hashPassword(newPassword);
    await execute("UPDATE users SET password_hash = ? WHERE id = ?", [newHash, user.id]);

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("Change password error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
