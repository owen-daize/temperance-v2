import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, verifyPassword } from "@/lib/auth";
import { queryOne, execute } from "@/lib/db";
import { getLinkedPartners } from "@/lib/notify";

/**
 * Change the authenticated user's email address.
 *
 * - Requires current password for verification
 * - Updates the user's email in the users table
 * - If the user has a partner, updates the partner's reference so they
 *   see the new email (partner_id link stays the same, but any
 *   partner_invites and device-sync references use the email)
 * - Triggers sync_requested on all user's devices so the desktop app
 *   picks up the new email on next heartbeat
 */
export async function PUT(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { newEmail, password } = await req.json();

    if (!newEmail || !password) {
      return NextResponse.json({ error: "New email and current password required" }, { status: 400 });
    }

    const normalizedEmail = newEmail.toLowerCase().trim();

    // Basic email format check
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return NextResponse.json({ error: "Invalid email format" }, { status: 400 });
    }

    // Verify current password
    const fullUser = await queryOne("SELECT password_hash FROM users WHERE id = ?", [user.id]);
    if (!fullUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const valid = await verifyPassword(password, String(fullUser.password_hash));
    if (!valid) {
      return NextResponse.json({ error: "Incorrect password" }, { status: 403 });
    }

    // Check if new email is already taken by another user
    const existing = await queryOne("SELECT id FROM users WHERE email = ? AND id != ?", [normalizedEmail, user.id]);
    if (existing) {
      return NextResponse.json({ error: "Email already in use" }, { status: 409 });
    }

    const oldEmail = user.email;

    // Update user's email
    await execute("UPDATE users SET email = ? WHERE id = ?", [normalizedEmail, user.id]);

    // Update any partner invites that reference the old email
    await execute(
      "UPDATE partner_invites SET to_email = ? WHERE to_email = ? AND status = 'pending'",
      [normalizedEmail, oldEmail]
    );

    // Trigger sync on all user's devices so the desktop app picks up the change
    await execute("UPDATE devices SET sync_requested = 1 WHERE user_id = ?", [user.id]);

    // If user has linked partner(s), trigger sync on their devices too
    const partners = await getLinkedPartners(user.id);
    for (const p of partners) {
      await execute("UPDATE devices SET sync_requested = 1 WHERE user_id = ?", [p.id]);
    }

    return NextResponse.json({ ok: true, email: normalizedEmail });
  } catch (err: any) {
    console.error("Change email error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
