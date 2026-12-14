import { NextRequest, NextResponse } from "next/server";
import { queryOne, execute } from "@/lib/db";
import { hashPassword, createToken } from "@/lib/auth";
import { sendVerificationEmail } from "@/lib/email";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { cookies } from "next/headers";

export async function POST(req: NextRequest) {
  try {
    const { email, password, role } = await req.json();

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password required" }, { status: 400 });
    }

    const ip = clientIpFromHeaders(req.headers);
    const rl = await checkRateLimit(`register:${ip}`, 6, 3600);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many registration attempts from this network. Please wait before trying again." },
        { status: 429 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
    }

    const existing = await queryOne("SELECT id, email_verified FROM users WHERE email = ?", [email.toLowerCase()]);
    if (existing) {
      // If they exist but aren't verified, let them re-register (overwrite)
      if (!Number(existing.email_verified)) {
        const hash = await hashPassword(password);
        await execute(
          "UPDATE users SET password_hash = ? WHERE id = ?",
          [hash, Number(existing.id)]
        );
        const code = generateCode();
        const expires = new Date(Date.now() + 15 * 60 * 1000).toISOString();
        await execute("DELETE FROM email_verification_tokens WHERE user_id = ?", [Number(existing.id)]);
        await execute(
          "INSERT INTO email_verification_tokens (user_id, code, expires_at) VALUES (?, ?, ?)",
          [Number(existing.id), code, expires]
        );
        await sendVerificationEmail(email, code);
        return NextResponse.json({ requireVerification: true, userId: Number(existing.id) });
      }
      return NextResponse.json({ error: "Account already exists" }, { status: 409 });
    }

    const hash = await hashPassword(password);
    const now = new Date().toISOString();

    const result = await execute(
      "INSERT INTO users (email, password_hash, role, created_at, partner_id, email_verified) VALUES (?, ?, 'user', ?, ?, 0)",
      [email.toLowerCase(), hash, now, null]
    );

    const userId = Number(result.lastInsertRowid);

    // Generate verification code
    const code = generateCode();
    const expires = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    await execute(
      "INSERT INTO email_verification_tokens (user_id, code, expires_at) VALUES (?, ?, ?)",
      [userId, code, expires]
    );

    await sendVerificationEmail(email, code);

    return NextResponse.json({ requireVerification: true, userId });
  } catch (err: any) {
    console.error("Register error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}

function generateCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}
