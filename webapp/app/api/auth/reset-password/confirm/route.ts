import { NextRequest, NextResponse } from "next/server";
import { queryOne, execute } from "@/lib/db";
import { hashPassword } from "@/lib/auth";

// POST: confirm password reset with token + new password
export async function POST(req: NextRequest) {
  try {
    const { token, password } = await req.json();
    if (!token || !password) {
      return NextResponse.json({ error: "Token and password required" }, { status: 400 });
    }

    if (password.length < 8) {
      return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
    }

    const resetToken = await queryOne(
      "SELECT id, email FROM password_reset_tokens WHERE token = ? AND used = 0 AND expires_at > ?",
      [token, new Date().toISOString()]
    );

    if (!resetToken) {
      return NextResponse.json({ error: "Invalid or expired reset link" }, { status: 400 });
    }

    const hash = await hashPassword(password);
    await execute("UPDATE users SET password_hash = ? WHERE email = ?", [hash, String(resetToken.email)]);
    await execute("UPDATE password_reset_tokens SET used = 1 WHERE id = ?", [Number(resetToken.id)]);

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("Confirm reset error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
