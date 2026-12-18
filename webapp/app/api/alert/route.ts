import { NextRequest, NextResponse } from "next/server";
import { queryOne, execute } from "@/lib/db";
import { purgeSentEmails } from "@/lib/email";
import nodemailer from "nodemailer";

/**
 * Partner alert endpoint — the Android app (and optionally the desktop
 * daemon) POST here to notify the accountability partner about flagged
 * content, new app installs, or other accountability events.
 *
 * Auth: device API key via `Authorization: Bearer <key>`, `x-api-key`
 * header, or `apiKey` in the JSON body. Falls back to unauthenticated
 * mode if no key but user_email + partner_email are present — still
 * sends, but marks the alert as unverified.
 *
 * Body:
 *   { subject, body, source?, user_email?, partner_email?, type? }
 *
 * The `type` field maps to notification preferences:
 *   - "block_alert"   → block_alerts preference
 *   - "app_install"   → (always sent — mandatory)
 *   - "uninstall"     → (always sent — mandatory)
 *   - "device_admin"  → (always sent — mandatory)
 *   - null/undefined  → always sent
 */

const transporter = nodemailer.createTransport({
  host: "smtp.gmail.com",
  port: 587,
  secure: false,
  auth: {
    user: process.env.SMTP_EMAIL,
    pass: process.env.SMTP_PASSWORD,
  },
});

function wrap(body: string): string {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://temperance-app.vercel.app").replace(/\/$/, "");
  return `
    <div style="font-family: Georgia, 'EB Garamond', serif; max-width: 560px; margin: 0 auto; padding: 32px 24px;">
      <div style="text-align: center; margin-bottom: 24px;">
        <img src="${baseUrl}/icon-192.png" alt="Temperance" width="44" height="44" style="display: block; margin: 0 auto 8px; border-radius: 10px;" />
        <h1 style="margin: 0; font-size: 1.4em; color: #1a1a2e; letter-spacing: 0.05em;">Temperance</h1>
      </div>
      ${body}
      <div style="margin-top: 32px; padding-top: 16px; border-top: 1px solid #e8e0d0; text-align: center; font-size: 0.8em; color: #aaa;">
        Temperance &mdash; Daily AI Accountability
      </div>
    </div>
  `;
}

/** Extract API key from various auth methods the clients may use. */
function extractApiKey(req: NextRequest, jsonBody: any): string | null {
  // Bearer token
  const authHeader = req.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  // x-api-key header (desktop convention)
  const xApiKey = req.headers.get("x-api-key");
  if (xApiKey) return xApiKey;
  // Body field
  if (jsonBody?.apiKey) return jsonBody.apiKey;
  return null;
}

/** Types that are always sent regardless of notification preferences. */
const MANDATORY_TYPES = new Set([
  "app_install",
  "uninstall",
  "uninstall_alert",
  "device_admin",
  "technical_failure",
]);

/** Check per-user notification preference. Returns true if should send. */
async function shouldSend(recipientEmail: string, type: string | undefined): Promise<boolean> {
  // Mandatory types always send
  if (!type || MANDATORY_TYPES.has(type)) return true;

  const row = await queryOne(
    "SELECT notification_prefs FROM users WHERE email = ?",
    [recipientEmail.toLowerCase()],
  );
  if (!row) return true; // unknown recipient → send

  let prefs: Record<string, boolean> = {};
  try { prefs = JSON.parse(String(row.notification_prefs || "{}")); } catch { prefs = {}; }

  // Global email toggle
  if (prefs.notify_via_email === false) return false;

  // Type-specific toggle
  const prefKey = type === "block_alert" || type === "block" ? "block_alerts"
    : type === "search_warning" || type === "search" ? "search_warnings"
    : null;
  if (prefKey && prefs[prefKey] === false) return false;

  return true;
}

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const { subject, body: alertBody, source, user_email, partner_email, type } = json;

    if (!subject || !alertBody) {
      return NextResponse.json({ error: "subject and body required" }, { status: 400 });
    }
    if (!process.env.SMTP_EMAIL || !process.env.SMTP_PASSWORD) {
      return NextResponse.json({ error: "SMTP not configured" }, { status: 500 });
    }

    // ── Auth: try to resolve device → user → partner ──────────────────
    const apiKey = extractApiKey(req, json);
    let recipientEmail: string | null = null;
    let senderLabel: string = user_email || "Unknown device";
    let verified = false;

    if (apiKey) {
      const device = await queryOne(
        "SELECT d.id, d.user_id, u.email FROM devices d JOIN users u ON u.id = d.user_id WHERE d.api_key = ?",
        [apiKey],
      );
      if (device) {
        verified = true;
        senderLabel = String(device.email);
        // Update device last_seen
        await execute("UPDATE devices SET last_seen = ? WHERE id = ?", [new Date().toISOString(), Number(device.id)]);
        // Find linked partner
        const user = await queryOne("SELECT partner_id FROM users WHERE id = ?", [Number(device.user_id)]);
        if (user?.partner_id) {
          const partner = await queryOne("SELECT email FROM users WHERE id = ?", [Number(user.partner_id)]);
          if (partner?.email) recipientEmail = String(partner.email);
        }
      }
    }

    // Fall back to explicit partner_email from payload
    if (!recipientEmail && partner_email) {
      recipientEmail = partner_email;
    }

    if (!recipientEmail) {
      return NextResponse.json({ ok: false, error: "No partner email — either register a device or provide partner_email" }, { status: 400 });
    }

    // ── Notification preferences gate ─────────────────────────────────
    if (!(await shouldSend(recipientEmail, type))) {
      return NextResponse.json({ ok: true, skipped: true, reason: "Recipient disabled this notification type" });
    }

    // ── Build the email ───────────────────────────────────────────────
    const sourceLabel = source ? ` (${source})` : "";
    const verifiedBadge = verified
      ? `<span style="color: #166534; font-size: 0.85em;">[verified device]</span>`
      : `<span style="color: #b8860b; font-size: 0.85em;">[unverified]</span>`;

    const html = wrap(`
      <div style="margin: 16px 0; padding: 16px; background: #fef3c7; border-radius: 8px; border-left: 4px solid #c9a84c;">
        <strong style="color: #92400e;">${escapeHtml(subject)}</strong>
        ${verifiedBadge}
      </div>
      <div style="margin: 16px 0; padding: 16px; background: #f9f9f9; border-radius: 8px;">
        <p style="color: #333; white-space: pre-wrap; margin: 0;">${escapeHtml(alertBody)}</p>
      </div>
      <p style="color: #888; font-size: 0.85em;">
        From: ${escapeHtml(senderLabel)}${escapeHtml(sourceLabel)}<br/>
        Time: ${new Date().toUTCString()}
      </p>
      <div style="text-align: center; margin: 24px 0;">
        <a href="${process.env.NEXT_PUBLIC_APP_URL || "https://temperance-app.vercel.app"}/dashboard"
           style="display: inline-block; padding: 14px 36px; background: #1a1a2e; color: white; text-decoration: none; border-radius: 8px; font-size: 1.05em;">
          View Dashboard
        </a>
      </div>
    `);

    // ── Send ──────────────────────────────────────────────────────────
    try {
      await transporter.sendMail({
        from: `"Temperance" <${process.env.SMTP_EMAIL}>`,
        to: recipientEmail,
        subject: `Temperance: ${subject}`,
        html,
      });
    } catch (smtpErr: any) {
      console.error("Alert SMTP failed:", smtpErr);
      return NextResponse.json({ ok: false, emailFailed: true, error: smtpErr.message });
    }

    // Permanently delete sent alert from Gmail (Sent, All Mail, Trash) before returning
    const purge = await purgeSentEmails({ delayMs: 2000, retryIfEmpty: true });
    if (!purge.ok) {
      console.warn("Alert sent-mail purge warning:", purge.error);
    }

    return NextResponse.json({ ok: true, verified });
  } catch (err: any) {
    console.error("Alert endpoint error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
