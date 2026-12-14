/**
 * Temperance Web — Email service via dedicated Gmail + Nodemailer.
 *
 * Uses a dedicated Gmail account (not the user's personal one)
 * for all transactional emails: verification, partner invites,
 * approval requests, alerts, etc.
 *
 * Env vars required:
 *   SMTP_EMAIL    — dedicated Gmail address
 *   SMTP_PASSWORD — Gmail app password for that account
 */

import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  host: "smtp.gmail.com",
  port: 587,
  secure: false,
  auth: {
    user: process.env.SMTP_EMAIL,
    pass: process.env.SMTP_PASSWORD,
  },
});

const FROM = `"Temperance" <${process.env.SMTP_EMAIL}>`;

async function send(to: string, subject: string, html: string) {
  if (!process.env.SMTP_EMAIL || !process.env.SMTP_PASSWORD) {
    console.error("SMTP not configured — skipping email to", to);
    return;
  }
  await transporter.sendMail({ from: FROM, to, subject, html });
}

// ── Email templates ─────────────────────────────────────────────────────────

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

export async function sendVerificationEmail(to: string, code: string) {
  await send(to, "Verify your Temperance account", wrap(`
    <p style="color: #333; font-size: 1.05em;">Enter this code to verify your email address:</p>
    <div style="text-align: center; margin: 24px 0;">
      <span style="display: inline-block; padding: 16px 32px; background: #1a1a2e; color: #c9a84c; font-size: 2em; font-weight: bold; letter-spacing: 0.2em; border-radius: 8px;">
        ${code}
      </span>
    </div>
    <p style="color: #888; font-size: 0.9em;">This code expires in 15 minutes. If you didn't create a Temperance account, you can ignore this email.</p>
  `));
}

export async function sendPasswordResetEmail(to: string, resetUrl: string) {
  await send(to, "Reset your Temperance password", wrap(`
    <p style="color: #333; font-size: 1.05em;">Click the button below to reset your password:</p>
    <div style="text-align: center; margin: 24px 0;">
      <a href="${resetUrl}" style="display: inline-block; padding: 14px 36px; background: #1a1a2e; color: white; text-decoration: none; border-radius: 8px; font-size: 1.05em;">
        Reset Password
      </a>
    </div>
    <p style="color: #888; font-size: 0.9em;">This link expires in 1 hour. If you didn't request a password reset, ignore this email.</p>
  `));
}

export async function sendPartnerInviteEmail(to: string, fromEmail: string, acceptUrl: string) {
  await send(to, `${fromEmail} invited you as their accountability partner`, wrap(`
    <p style="color: #333; font-size: 1.05em;">
      <strong>${fromEmail}</strong> has invited you to be their accountability partner on Temperance.
    </p>
    <p style="color: #555;">
      As an accountability partner, you'll be able to monitor their browsing activity,
      receive alerts, and approve or deny changes to their content blocking settings.
    </p>
    <div style="text-align: center; margin: 24px 0;">
      <a href="${acceptUrl}" style="display: inline-block; padding: 14px 36px; background: #166534; color: white; text-decoration: none; border-radius: 8px; font-size: 1.05em;">
        View Invite
      </a>
    </div>
    <p style="color: #888; font-size: 0.9em;">Sign in or create a Temperance account to respond to this invite.</p>
  `));
}

export async function sendApprovalRequestEmail(partnerEmail: string, userEmail: string, requestType: string, details: string) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://temperance-app.vercel.app";
  await send(partnerEmail, `Temperance: ${userEmail} needs your approval`, wrap(`
    <p style="color: #333; font-size: 1.05em;">
      <strong>${userEmail}</strong> is requesting a change that requires your approval:
    </p>
    <div style="margin: 16px 0; padding: 16px; background: #fef3c7; border-radius: 8px; border-left: 4px solid #c9a84c;">
      <strong style="color: #92400e;">${requestType}</strong>
      <p style="margin: 8px 0 0; color: #555;">${details}</p>
    </div>
    <p style="color: #555;">
      Log in to your Temperance dashboard to approve or deny this request.
    </p>
    <div style="text-align: center; margin: 24px 0;">
      <a href="${appUrl}/dashboard" style="display: inline-block; padding: 14px 36px; background: #1a1a2e; color: white; text-decoration: none; border-radius: 8px; font-size: 1.05em;">
        Review Request
      </a>
    </div>
  `));
}

export async function sendApprovalRequestNoticeToUser(userEmail: string, requestType: string, details: string) {
  await send(userEmail, "Temperance: Your request has been sent to your partner", wrap(`
    <p style="color: #333; font-size: 1.05em;">Your request has been submitted and is awaiting partner approval:</p>
    <div style="margin: 16px 0; padding: 16px; background: #f0f9ff; border-radius: 8px; border-left: 4px solid #2a6496;">
      <strong style="color: #1a1a2e;">${requestType}</strong>
      <p style="margin: 8px 0 0; color: #555;">${details}</p>
    </div>
    <p style="color: #888; font-size: 0.9em;">Your accountability partner will review this request. You'll be notified once they respond.</p>
  `));
}

export async function sendApprovalResultEmail(userEmail: string, requestType: string, approved: boolean, partnerEmail: string) {
  const status = approved ? "Approved" : "Denied";
  const statusColor = approved ? "#166534" : "#8b0000";
  const statusBg = approved ? "#dcfce7" : "#fde8e8";

  await send(userEmail, `Temperance: Your request was ${status.toLowerCase()}`, wrap(`
    <p style="color: #333; font-size: 1.05em;">Your accountability partner has responded to your request:</p>
    <div style="margin: 16px 0; padding: 16px; background: ${statusBg}; border-radius: 8px; text-align: center;">
      <div style="font-size: 1.4em; font-weight: bold; color: ${statusColor};">${status}</div>
      <p style="margin: 8px 0 0; color: #555;">${requestType}</p>
      <p style="margin: 4px 0 0; color: #888; font-size: 0.85em;">by ${partnerEmail}</p>
    </div>
  `));
}

export async function sendDeviceRemovedEmail(to: string, deviceName: string, removedBy: string) {
  await send(to, "Temperance: A device was removed", wrap(`
    <p style="color: #333; font-size: 1.05em;">
      A device has been removed from your Temperance account:
    </p>
    <div style="margin: 16px 0; padding: 16px; background: #fde8e8; border-radius: 8px; border-left: 4px solid #8b0000;">
      <strong style="color: #8b0000;">${deviceName}</strong>
      <p style="margin: 8px 0 0; color: #555;">Removed by ${removedBy}</p>
    </div>
    <p style="color: #888; font-size: 0.9em;">This device will no longer sync data with Temperance.</p>
  `));
}

export async function sendPartnerRemovedEmail(to: string, otherEmail: string, removedBy: string) {
  await send(to, "Temperance: Accountability partnership ended", wrap(`
    <p style="color: #333; font-size: 1.05em;">
      The accountability partnership between you and <strong>${otherEmail}</strong> has been ended.
    </p>
    <div style="margin: 16px 0; padding: 16px; background: #fef3c7; border-radius: 8px; border-left: 4px solid #c9a84c;">
      <strong style="color: #92400e;">Partnership Removed</strong>
      <p style="margin: 8px 0 0; color: #555;">Removed by ${removedBy}</p>
    </div>
    <p style="color: #888; font-size: 0.9em;">You can set up a new accountability partner from your Temperance dashboard.</p>
  `));
}

export async function sendTechnicalFailureEmail(to: string, reason: string) {
  await send(to, "Temperance: Technical Failure Alert", wrap(`
    <div style="margin: 16px 0; padding: 16px; background: #fde8e8; border-radius: 8px; border-left: 4px solid #8b0000;">
      <strong style="color: #8b0000;">Technical Failure</strong>
      <p style="margin: 8px 0 0; color: #555;">${reason}</p>
    </div>
    <p style="color: #333;">
      The content blocker has been automatically disabled due to a technical issue.
      The user is currently <strong>unprotected</strong>. Please investigate and restart the service.
    </p>
  `));
}

export async function sendRemoteShutdownAlert(
  partnerEmail: string,
  userEmail: string,
  deviceName: string,
  triggeredBy: "user" | "partner" | "admin" | "developer"
) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://temperance-app.vercel.app";
  const who = triggeredBy === "user"
    ? `<strong>${userEmail}</strong> (the monitored user)`
    : triggeredBy === "admin"
    ? `a <strong>Temperance admin</strong>`
    : triggeredBy === "developer"
    ? `<strong>${userEmail}</strong> (using developer privileges)`
    : `<strong>${partnerEmail}</strong> (accountability partner)`;
  const devWarning = triggeredBy === "developer" ? `
    <div style="margin: 12px 0; padding: 12px 16px; background: #fef3c7; border-radius: 8px; border-left: 4px solid #92400e;">
      <strong style="color: #92400e;">&#9888; Developer Circumvention Warning</strong>
      <p style="margin: 8px 0 0; color: #555;">
        This user has developer/admin access to Temperance and used those privileges to initiate this shutdown.
        This <strong>could be an attempt to circumvent accountability protections</strong>. Please follow up with them directly.
      </p>
    </div>` : "";
  await send(partnerEmail, `Temperance: Remote shutdown initiated on ${deviceName}`, wrap(`
    <div style="margin: 16px 0; padding: 16px; background: #fde8e8; border-radius: 8px; border-left: 4px solid #8b0000;">
      <strong style="color: #8b0000;">Remote Shutdown</strong>
      <p style="margin: 8px 0 0; color: #555;">
        ${who} has remotely shut down the content blocker on <strong>${deviceName}</strong>.
      </p>
    </div>
    ${devWarning}
    <p style="color: #333;">
      All content blocking, DNS filtering, and monitoring on this device has been stopped.
      The user is currently <strong>unprotected</strong>.
    </p>
    <p style="color: #555;">
      To re-enable protection, open the Temperance app on the device and click "Enable Blocker".
    </p>
    <div style="text-align: center; margin: 24px 0;">
      <a href="${appUrl}/dashboard" style="display: inline-block; padding: 14px 36px; background: #1a1a2e; color: white; text-decoration: none; border-radius: 8px; font-size: 1.05em;">
        View Dashboard
      </a>
    </div>
  `));
}

// ── Temperance v2 Daily Report & Immediate Alert Emails ─────────────────────

function esc(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendDailyReportEmail(
  to: string,
  opts: {
    subjectUserEmail: string;
    recipientRole: "user" | "partner";
    reportDate: string;
    overallStatus: string;
    executiveSummary: string;
    highConfidenceCount: number;
    reviewCount: number;
    circumventionCount: number;
    highlights: { title: string; summary: string; tier: "high" | "review" | "circumvention" }[];
  }
) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://temperance-app.vercel.app";

  const statusMeta: Record<string, { label: string; bg: string; border: string; text: string }> = {
    clean: { label: "All Clear", bg: "#ecfdf5", border: "#166534", text: "#166534" },
    review_recommended: { label: "Worth Discussing", bg: "#fefce8", border: "#ca8a04", text: "#854d0e" },
    integrity_notice: { label: "Device Integrity Notice", bg: "#eff6ff", border: "#1d4ed8", text: "#1e40af" },
    high_confidence: { label: "Action Needed — High-Confidence Flag", bg: "#fef2f2", border: "#b91c1c", text: "#991b1b" },
  };
  const badge = statusMeta[opts.overallStatus] || statusMeta.review_recommended;

  const subjectPrefix =
    opts.recipientRole === "partner"
      ? `Temperance Daily Report (${opts.subjectUserEmail})`
      : "Your Temperance Daily Report";

  const itemBlocks = opts.highlights.slice(0, 8).map((item) => {
    const color =
      item.tier === "high" ? "#b91c1c" : item.tier === "circumvention" ? "#1d4ed8" : "#ca8a04";
    const tag =
      item.tier === "high"
        ? "HIGH CONFIDENCE"
        : item.tier === "circumvention"
        ? "INTEGRITY / CIRCUMVENTION"
        : "WORTH DISCUSSING";
    return `
      <div style="margin: 10px 0; padding: 12px 14px; background: #faf8f4; border-left: 4px solid ${color}; border-radius: 6px;">
        <div style="font-size: 0.72em; letter-spacing: 0.08em; color: ${color}; font-weight: bold;">${tag}</div>
        <div style="font-weight: bold; color: #1a1a2e; margin-top: 2px;">${esc(item.title)}</div>
        <div style="color: #555; font-size: 0.94em; margin-top: 4px;">${esc(item.summary)}</div>
      </div>`;
  }).join("");

  await send(
    to,
    `${subjectPrefix} — ${opts.reportDate} (${badge.label})`,
    wrap(`
      <div style="margin: 0 0 18px; padding: 14px 18px; background: ${badge.bg}; border-left: 4px solid ${badge.border}; border-radius: 8px;">
        <div style="font-size: 0.8em; text-transform: uppercase; letter-spacing: 0.08em; color: ${badge.text};">
          ${esc(opts.reportDate)} &middot; ${esc(badge.label)}
        </div>
        <p style="margin: 8px 0 0; color: #222; font-size: 1.02em; line-height: 1.5;">
          ${esc(opts.executiveSummary)}
        </p>
      </div>
      <div style="display: flex; gap: 8px; margin: 12px 0 18px; font-size: 0.9em; color: #555;">
        <span>High-Confidence: <strong>${opts.highConfidenceCount}</strong></span> &nbsp;&middot;&nbsp;
        <span>Worth Discussing: <strong>${opts.reviewCount}</strong></span> &nbsp;&middot;&nbsp;
        <span>Integrity: <strong>${opts.circumventionCount}</strong></span>
      </div>
      ${itemBlocks}
      <div style="text-align: center; margin: 24px 0 8px;">
        <a href="${appUrl}/dashboard" style="display: inline-block; padding: 13px 32px; background: #1a1a2e; color: white; text-decoration: none; border-radius: 8px; font-size: 1.02em;">
          Open Full Report
        </a>
      </div>
      <p style="color: #888; font-size: 0.85em; text-align: center;">
        ${
          opts.recipientRole === "partner"
            ? "You can mark reviewed items as legitimate exceptions in the dashboard to teach the AI for future reports."
            : "You can add honest context notes to any item in the dashboard for your accountability partner."
        }
      </p>
    `)
  );
}

export async function sendImmediateAlertEmail(
  to: string,
  opts: {
    subject: string;
    headline: string;
    detail: string;
    severity?: "high" | "info";
  }
) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://temperance-app.vercel.app";
  const isHigh = opts.severity !== "info";
  const bg = isHigh ? "#fef2f2" : "#eff6ff";
  const border = isHigh ? "#b91c1c" : "#1d4ed8";
  const text = isHigh ? "#991b1b" : "#1e40af";

  await send(
    to,
    `Temperance Alert: ${opts.subject}`,
    wrap(`
      <div style="margin: 16px 0; padding: 16px; background: ${bg}; border-radius: 8px; border-left: 4px solid ${border};">
        <strong style="color: ${text}; font-size: 1.05em;">${esc(opts.headline)}</strong>
        <p style="margin: 8px 0 0; color: #333; line-height: 1.5;">${esc(opts.detail)}</p>
      </div>
      <div style="text-align: center; margin: 24px 0;">
        <a href="${appUrl}/dashboard" style="display: inline-block; padding: 13px 32px; background: #1a1a2e; color: white; text-decoration: none; border-radius: 8px; font-size: 1.02em;">
          View Dashboard
        </a>
      </div>
    `)
  );
}
