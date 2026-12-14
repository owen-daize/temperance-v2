import { NextRequest, NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import nodemailer from "nodemailer";
import * as tls from "tls";

/**
 * Email relay API — desktop app sends emails through the webapp's
 * dedicated Gmail instead of needing its own SMTP credentials.
 *
 * Authenticated via device API key.
 *
 * The desktop app may include a `type` field in the JSON body to indicate
 * the kind of notification (e.g. "block_alert", "heartbeat").  When present,
 * we look up each recipient's notification preferences and skip sending if
 * the recipient has disabled that notification type.
 *
 * Mandatory notification types that can never be suppressed:
 *   - technical_failure
 *   - uninstall_alert
 *   - partner_invite / partner_removal
 *   - approval_request / approval_response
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

/**
 * Map the email `type` field (sent by the desktop app) to the notification
 * preference key stored in the user's notification_prefs JSON.
 * Returns null for mandatory notifications that cannot be suppressed.
 */
function emailTypeToPrefKey(type: string | undefined): string | null {
  if (!type) return null; // no type means legacy call — always send

  const mapping: Record<string, string | null> = {
    // Toggleable notifications
    block_alert: "block_alerts",
    block: "block_alerts",
    search_warning: "search_warnings",
    search: "search_warnings",
    heartbeat: "heartbeat",
    startup: "startup_shutdown",
    shutdown: "startup_shutdown",
    startup_shutdown: "startup_shutdown",
    weekly_review: "weekly_review",
    weekly_summary: "weekly_review",
    whitelist_change: "whitelist_changes",
    whitelist: "whitelist_changes",
    dev_mode_change: "dev_mode_changes",
    dev_mode: "dev_mode_changes",

    // Mandatory — always send (return null)
    technical_failure: null,
    uninstall_alert: null,
    uninstall: null,
    partner_invite: null,
    partner_removal: null,
    approval_request: null,
    approval_response: null,
  };

  return type in mapping ? mapping[type] : null;
}

const NOTIFICATION_DEFAULTS: Record<string, boolean> = {
  block_alerts: true,
  search_warnings: true,
  heartbeat: false,
  startup_shutdown: true,
  weekly_review: true,
  whitelist_changes: true,
  dev_mode_changes: true,
  notify_via_email: true,
  notify_via_push: false,
};

/**
 * Check whether a recipient has this notification type enabled for email delivery.
 * Checks both the specific notification type pref AND notify_via_email.
 */
async function isNotificationEnabled(email: string, prefKey: string | null): Promise<boolean> {
  const row = await queryOne(
    "SELECT notification_prefs FROM users WHERE email = ?",
    [email.toLowerCase()]
  );
  if (!row) return true; // recipient not in DB — send anyway

  let prefs: Record<string, boolean> = {};
  try {
    prefs = JSON.parse(String(row.notification_prefs || "{}"));
  } catch {
    prefs = {};
  }

  // Check if user has email delivery enabled
  const emailEnabled = "notify_via_email" in prefs ? prefs.notify_via_email : (NOTIFICATION_DEFAULTS.notify_via_email ?? true);
  if (!emailEnabled) return false;

  // If no specific pref key (mandatory notification), always send
  if (!prefKey) return true;

  // If the user has explicitly set the pref, respect it; otherwise use default
  if (prefKey in prefs) return prefs[prefKey];
  return NOTIFICATION_DEFAULTS[prefKey] ?? true;
}

/**
 * Delete the most recent message from Gmail's Sent folder.
 * Runs async after sending — failures are logged but don't block the response.
 */
/**
 * Delete the most recent message from Gmail's Sent folder using raw IMAP
 * commands over TLS. Avoids ImapFlow which has issues on Vercel serverless.
 */
async function cleanupSentFolder() {
  if (!process.env.SMTP_EMAIL || !process.env.SMTP_PASSWORD) return;

  // Brief delay — Gmail needs a moment to file the message in Sent
  await new Promise((r) => setTimeout(r, 2000));

  const user = process.env.SMTP_EMAIL;
  const pass = process.env.SMTP_PASSWORD;

  return new Promise<void>((resolve) => {
    let buf = "";
    let dataResolve: (() => void) | null = null;

    const socket = tls.connect(993, "imap.gmail.com", { servername: "imap.gmail.com" });
    const timeout = setTimeout(() => { try { socket.destroy(); } catch {} resolve(); }, 15000);

    socket.on("error", () => { clearTimeout(timeout); resolve(); });
    socket.on("data", (chunk: Buffer) => {
      buf += chunk.toString();
      if (dataResolve) dataResolve();
    });

    function waitFor(pattern: RegExp): Promise<string> {
      return new Promise((res) => {
        const check = () => {
          if (pattern.test(buf)) {
            const snapshot = buf;
            buf = "";
            dataResolve = null;
            res(snapshot);
            return true;
          }
          return false;
        };
        if (check()) return;
        dataResolve = () => { check() && (dataResolve = null); };
      });
    }

    let tagN = 0;
    function tag() { return `A${++tagN}`; }

    function cmd(command: string): Promise<string> {
      const t = tag();
      socket.write(`${t} ${command}\r\n`);
      return waitFor(new RegExp(`^${t} `, "m"));
    }

    (async () => {
      try {
        await waitFor(/^\* OK/m);

        // Quote user and password to handle spaces/special chars
        const loginResp = await cmd(`LOGIN "${user}" "${pass}"`);
        if (/^A\d+ NO/m.test(loginResp)) { throw new Error("IMAP login failed"); }

        await cmd(`SELECT "[Gmail]/Sent Mail"`);

        const searchResp = await cmd(`SEARCH ALL`);
        const m = searchResp.match(/\* SEARCH ([\d ]+)/);
        if (m) {
          const ids = m[1].trim().split(/\s+/);
          // Flag ALL messages for deletion, not just the last one
          await cmd(`STORE ${ids.join(",")} +FLAGS (\\Deleted)`);
          await cmd(`EXPUNGE`);
        }

        await cmd(`LOGOUT`);
      } catch {
        // Best effort
      }
      clearTimeout(timeout);
      try { socket.destroy(); } catch {}
      resolve();
    })();
  });
}

export async function POST(req: NextRequest) {
  try {
    const { apiKey, to, subject, html, type } = await req.json();

    if (!apiKey) {
      return NextResponse.json({ error: "API key required" }, { status: 401 });
    }

    // Verify API key belongs to a device
    const device = await queryOne(
      "SELECT d.id, d.user_id, u.email FROM devices d JOIN users u ON u.id = d.user_id WHERE d.api_key = ?",
      [apiKey]
    );
    if (!device) {
      return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
    }

    if (!to || !subject || !html) {
      return NextResponse.json({ error: "to, subject, and html required" }, { status: 400 });
    }

    if (!process.env.SMTP_EMAIL || !process.env.SMTP_PASSWORD) {
      return NextResponse.json({ error: "SMTP not configured" }, { status: 500 });
    }

    let recipients = Array.isArray(to) ? to : [to];

    // Check notification preferences — filter out recipients who have disabled
    // this notification type or email delivery entirely.
    // Mandatory types (prefKey === null) still respect notify_via_email.
    const prefKey = emailTypeToPrefKey(type);
    const filtered: string[] = [];
    for (const email of recipients) {
      if (await isNotificationEnabled(email, prefKey)) {
        filtered.push(email);
      }
    }
    if (filtered.length === 0) {
      return NextResponse.json({ ok: true, skipped: true, reason: "All recipients have disabled this notification type or email delivery" });
    }
    recipients = filtered;

    try {
      await transporter.sendMail({
        from: `"Temperance" <${process.env.SMTP_EMAIL}>`,
        to: recipients.join(", "),
        subject,
        html,
      });
    } catch (smtpErr: any) {
      // Return 200 with emailFailed flag so the daemon can detect SMTP failure
      // and fall back to push notifications (vs a 500 which means API unreachable)
      console.error("SMTP delivery failed:", smtpErr);
      return NextResponse.json({ ok: false, emailFailed: true, error: smtpErr.message || "SMTP error" });
    }

    // Delete the sent email from Gmail's Sent folder before returning
    // (must await — Vercel kills the function after response is sent)
    try {
      await cleanupSentFolder();
    } catch (err) {
      console.error("Sent folder cleanup failed:", err);
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("Email relay error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
