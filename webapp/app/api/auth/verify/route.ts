import { NextRequest, NextResponse } from "next/server";
import { queryOne, execute } from "@/lib/db";
import { createToken } from "@/lib/auth";
import { sendVerificationEmail } from "@/lib/email";
import { cookies } from "next/headers";

// POST: verify email with code
export async function POST(req: NextRequest) {
  try {
    const { userId, code } = await req.json();
    if (!userId || !code) {
      return NextResponse.json({ error: "User ID and code required" }, { status: 400 });
    }

    const token = await queryOne(
      "SELECT id, user_id FROM email_verification_tokens WHERE user_id = ? AND code = ? AND used = 0 AND expires_at > ?",
      [userId, code, new Date().toISOString()]
    );

    if (!token) {
      return NextResponse.json({ error: "Invalid or expired code" }, { status: 400 });
    }

    // Mark token as used and user as verified
    await execute("UPDATE email_verification_tokens SET used = 1 WHERE id = ?", [Number(token.id)]);
    await execute("UPDATE users SET email_verified = 1 WHERE id = ?", [userId]);

    // Get user and create session
    const user = await queryOne("SELECT id, email, role, partner_id FROM users WHERE id = ?", [userId]);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const jwt = createToken({
      id: Number(user.id),
      email: String(user.email),
      role: user.role as "user" | "partner",
      partner_id: user.partner_id ? Number(user.partner_id) : null,
    });

    const cookieStore = await cookies();
    cookieStore.set("temperance-token", jwt, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60,
      path: "/",
    });

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("Verify error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}

// PUT: resend verification code
export async function PUT(req: NextRequest) {
  try {
    const { userId } = await req.json();
    if (!userId) {
      return NextResponse.json({ error: "User ID required" }, { status: 400 });
    }

    const user = await queryOne("SELECT email, email_verified FROM users WHERE id = ?", [userId]);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (Number(user.email_verified)) {
      return NextResponse.json({ error: "Email already verified" }, { status: 400 });
    }

    // Invalidate old tokens
    await execute("UPDATE email_verification_tokens SET used = 1 WHERE user_id = ?", [userId]);

    const code = String(Math.floor(100000 + Math.random() * 900000));
    const expires = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    await execute(
      "INSERT INTO email_verification_tokens (user_id, code, expires_at) VALUES (?, ?, ?)",
      [userId, code, expires]
    );

    await sendVerificationEmail(String(user.email), code);

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("Resend verify error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
