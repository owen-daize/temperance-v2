import { NextRequest, NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import { verifyPassword, createToken } from "@/lib/auth";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { cookies } from "next/headers";

export async function POST(req: NextRequest) {
  try {
    const { email, password, role: requestedRole } = await req.json();

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password required" }, { status: 400 });
    }

    const ip = clientIpFromHeaders(req.headers);
    const rl = await checkRateLimit(`login:${ip}:${String(email).toLowerCase()}`, 15, 900);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many sign-in attempts. Please try again in ${Math.ceil(rl.retryAfterSec / 60)} minute(s).` },
        { status: 429 }
      );
    }

    const user = await queryOne(
      "SELECT id, email, password_hash, role, partner_id, email_verified FROM users WHERE email = ?",
      [email.toLowerCase()]
    );

    if (!user) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    const valid = await verifyPassword(password, String(user.password_hash));
    if (!valid) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    // Check email verification
    if (!Number(user.email_verified)) {
      return NextResponse.json({
        error: "Email not verified",
        requireVerification: true,
        userId: Number(user.id),
      }, { status: 403 });
    }

    const userId = Number(user.id);
    let effectiveRole: "user" | "partner" = "user";

    if (requestedRole === "user" || requestedRole === "partner") {
      // Explicit role requested (e.g. from invite flow)
      effectiveRole = requestedRole;
    } else {
      // Smart default: check devices, partner links, and stored preference
      const hasDevices = await queryOne(
        "SELECT 1 FROM devices WHERE user_id = ? LIMIT 1",
        [userId]
      );
      const isPartner = await queryOne(
        "SELECT 1 FROM users WHERE partner_id = ? LIMIT 1",
        [userId]
      );

      if (hasDevices && !isPartner) {
        // Has devices, not a partner to anyone → user dashboard
        effectiveRole = "user";
      } else if (!hasDevices && isPartner) {
        // No devices, is a partner → partner dashboard
        effectiveRole = "partner";
      } else if (hasDevices && isPartner) {
        // Both — check stored preference
        const pref = await queryOne(
          "SELECT value FROM synced_settings WHERE user_id = ? AND device_id IS NULL AND key = 'preferred_dashboard'",
          [userId]
        );
        effectiveRole = pref && String(pref.value) === "partner" ? "partner" : "user";
      }
      // else: neither devices nor partner → default "user"
    }

    const token = createToken({
      id: userId,
      email: String(user.email),
      role: effectiveRole,
      partner_id: user.partner_id ? Number(user.partner_id) : null,
    });

    const cookieStore = await cookies();
    cookieStore.set("temperance-token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60,
      path: "/",
    });

    // `token` is returned in the body for native clients (Dominion desktop app)
    // that cannot use the httpOnly cookie. The browser dashboard uses the cookie.
    return NextResponse.json({ ok: true, token, user: { id: userId, email: user.email, role: effectiveRole } });
  } catch (err: any) {
    console.error("Login error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
