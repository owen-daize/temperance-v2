import { NextRequest, NextResponse } from "next/server";
import { queryOne, execute } from "@/lib/db";
import { verifyPassword, apiKeyFromRequest, verifyToken } from "@/lib/auth";
import crypto from "crypto";

/**
 * Device linking API. Two auth paths:
 *
 *  - email + password in the body (Temperance desktop), or
 *  - a session JWT in `x-api-key` / `Authorization: Bearer` (Dominion desktop,
 *    which logs in first and then links the device).
 *
 * Returns an API key + device id for the new device plus user/partner info.
 * App type comes from `appType` or `app` ("dominion" | "temperance").
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, password, deviceName, appType, app, platform } = body;

    let user: any = null;

    if (email && password) {
      // Credential path (Temperance)
      user = await queryOne(
        "SELECT id, email, password_hash, role, partner_id, email_verified FROM users WHERE email = ?",
        [String(email).toLowerCase()]
      );
      if (!user) {
        return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
      }
      const valid = await verifyPassword(password, String(user.password_hash));
      if (!valid) {
        return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
      }
    } else {
      // Token path (Dominion): a session JWT obtained from /api/auth/login
      const token = apiKeyFromRequest(req);
      const claims = token ? verifyToken(token) : null;
      if (!claims) {
        return NextResponse.json({ error: "Authentication required" }, { status: 401 });
      }
      user = await queryOne(
        "SELECT id, email, password_hash, role, partner_id, email_verified FROM users WHERE id = ?",
        [Number(claims.id)]
      );
      if (!user) {
        return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
      }
    }

    if (!Number(user.email_verified)) {
      return NextResponse.json({ error: "Email not verified. Log in to the web dashboard first." }, { status: 403 });
    }

    // Create a device for this user
    const apiKey = `tmpr_${crypto.randomBytes(32).toString("hex")}`;
    const now = new Date().toISOString();
    const name = deviceName || `${platform || "Desktop"} (${now.substring(0, 10)})`;

    const deviceType = (appType || app) === "dominion" ? "dominion" : "temperance";
    const normalizedPlatform =
      typeof platform === "string" && ["linux", "windows", "android", "macos"].includes(platform.toLowerCase())
        ? platform.toLowerCase()
        : null;
    const insert = await execute(
      "INSERT INTO devices (user_id, name, api_key, platform, created_at, app_type) VALUES (?, ?, ?, ?, ?, ?)",
      [Number(user.id), name, apiKey, normalizedPlatform, now, deviceType]
    );
    const deviceId = Number(insert.lastInsertRowid);

    // Get partner info if linked
    let partnerEmail: string | null = null;
    if (user.partner_id) {
      const partner = await queryOne("SELECT email FROM users WHERE id = ?", [Number(user.partner_id)]);
      if (partner) partnerEmail = String(partner.email);
    } else {
      // Check reverse — someone has this user as partner
      const reverse = await queryOne("SELECT email FROM users WHERE partner_id = ?", [Number(user.id)]);
      if (reverse) partnerEmail = String(reverse.email);
    }

    // If partner_all_devices is on, grant access to the new device automatically
    const allAccess = await queryOne(
      "SELECT value FROM synced_settings WHERE user_id = ? AND key = 'partner_all_devices'",
      [Number(user.id)]
    );
    // Auto-grant handled by the "all devices" flag — no explicit insert needed

    return NextResponse.json({
      ok: true,
      apiKey,
      deviceId,
      userEmail: String(user.email),
      partnerEmail,
      deviceName: name,
    });
  } catch (err: any) {
    console.error("Device link error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
