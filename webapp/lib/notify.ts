/**
 * Temperance v2 — Unified Email + Web Push Notification Dispatcher.
 *
 * Honors each recipient's independent notification preferences:
 *   - notify_via_email (boolean, default true)
 *   - notify_via_push  (boolean, default false)
 *   - daily_report     (boolean, default true)
 *   - immediate_alerts (boolean, default true)
 *   - policy_changes   (boolean, default true)
 *
 * For mandatory immediate alerts (such as the user voluntarily ending logging
 * or service tampering), we ALWAYS deliver to the partner via their preferred
 * channels — falling back to email if push is selected with 0 subscriptions.
 */

import { queryAll, queryOne } from "@/lib/db";
import { sendDailyReportEmail, sendImmediateAlertEmail, purgeSentEmails } from "@/lib/email";
import { sendPushToUser } from "@/lib/push";
import type { DailyReportPayload } from "@/lib/ai-review";

export interface ResolvedNotificationPrefs {
  daily_report: boolean;
  immediate_alerts: boolean;
  policy_changes: boolean;
  notify_via_email: boolean;
  notify_via_push: boolean;
}

const V2_DEFAULTS: ResolvedNotificationPrefs = {
  daily_report: true,
  immediate_alerts: true,
  policy_changes: true,
  notify_via_email: true,
  notify_via_push: false,
};

export async function getUserNotificationPrefs(
  userId: number,
  role: "user" | "partner"
): Promise<ResolvedNotificationPrefs> {
  const row = await queryOne(
    "SELECT notification_prefs FROM users WHERE id = ?",
    [userId]
  );
  let parsed: any = {};
  try {
    parsed = JSON.parse(String(row?.notification_prefs || "{}"));
  } catch {
    parsed = {};
  }

  const scoped =
    parsed && (parsed.user || parsed.partner)
      ? parsed[role] || {}
      : parsed || {};

  return {
    daily_report:
      typeof scoped.daily_report === "boolean"
        ? scoped.daily_report
        : V2_DEFAULTS.daily_report,
    immediate_alerts:
      typeof scoped.immediate_alerts === "boolean"
        ? scoped.immediate_alerts
        : V2_DEFAULTS.immediate_alerts,
    policy_changes:
      typeof scoped.policy_changes === "boolean"
        ? scoped.policy_changes
        : V2_DEFAULTS.policy_changes,
    notify_via_email:
      typeof scoped.notify_via_email === "boolean"
        ? scoped.notify_via_email
        : V2_DEFAULTS.notify_via_email,
    notify_via_push:
      typeof scoped.notify_via_push === "boolean"
        ? scoped.notify_via_push
        : V2_DEFAULTS.notify_via_push,
  };
}

/** Find all linked partners for a monitored user (supports both partner_links and legacy partner_id). */
export async function getLinkedPartners(
  userId: number
): Promise<{ id: number; email: string }[]> {
  const partners: { id: number; email: string }[] = [];
  const seen = new Set<number>();

  const rows = await queryAll(
    `SELECT u.id, u.email FROM partner_links pl
     JOIN users u ON u.id = pl.partner_id
     WHERE pl.user_id = ?`,
    [userId]
  );
  for (const r of rows) {
    const id = Number(r.id);
    if (!seen.has(id)) {
      seen.add(id);
      partners.push({ id, email: String(r.email) });
    }
  }

  const userRow = await queryOne(
    `SELECT p.id, p.email FROM users u
     JOIN users p ON p.id = u.partner_id
     WHERE u.id = ? AND u.partner_id IS NOT NULL`,
    [userId]
  );
  if (userRow) {
    const id = Number(userRow.id);
    if (!seen.has(id)) {
      seen.add(id);
      partners.push({ id, email: String(userRow.email) });
    }
  }

  return partners;
}

/**
 * Deliver a generated daily report to BOTH the user and all linked partners
 * using each recipient's chosen Email and/or Push notification channels.
 */
export async function dispatchDailyReportNotifications(
  userId: number,
  reportDate: string,
  report: DailyReportPayload,
  opts?: { deferSentPurge?: boolean }
): Promise<{ emailsSent: number; pushesSent: number }> {
  const userRow = await queryOne("SELECT id, email FROM users WHERE id = ?", [
    userId,
  ]);
  if (!userRow) return { emailsSent: 0, pushesSent: 0 };

  const userEmail = String(userRow.email);
  const partners = await getLinkedPartners(userId);

  const highlights: {
    title: string;
    summary: string;
    tier: "high" | "review" | "circumvention";
  }[] = [
    ...report.high_confidence_flags.map((f) => ({
      title: f.title,
      summary: f.summary,
      tier: "high" as const,
    })),
    ...report.circumvention_notices.map((c) => ({
      title: c.title,
      summary: `${c.bypass_risk} ${c.recommendation}`.trim(),
      tier: "circumvention" as const,
    })),
    ...report.review_recommended.map((r) => ({
      title: r.title,
      summary: r.summary,
      tier: "review" as const,
    })),
  ];

  const statusLabel: Record<string, string> = {
    clean: "All Clear",
    review_recommended: "Worth Discussing",
    integrity_notice: "Integrity Notice",
    high_confidence: "High-Confidence Flag",
  };

  let emailsSent = 0;
  let pushesSent = 0;

  const recipients: { id: number; email: string; role: "user" | "partner" }[] = [
    { id: userId, email: userEmail, role: "user" },
    ...partners.map((p) => ({ id: p.id, email: p.email, role: "partner" as const })),
  ];

  try {
    for (const r of recipients) {
      const prefs = await getUserNotificationPrefs(r.id, r.role);
      if (!prefs.daily_report) continue;

      let pushDelivered = 0;
      if (prefs.notify_via_push) {
        try {
          pushDelivered = await sendPushToUser(r.id, {
            title:
              r.role === "partner"
                ? `Daily Report (${userEmail}): ${statusLabel[report.overall_status] || "Ready"}`
                : `Your Daily Report (${reportDate}): ${statusLabel[report.overall_status] || "Ready"}`,
            body: report.executive_summary.slice(0, 180),
            url: "/dashboard",
            tag: `daily-report-${reportDate}`,
          });
          pushesSent += pushDelivered;
        } catch (e) {
          console.warn("Daily report push failed for user", r.id, e);
        }
      }

      // Send email if enabled, OR as fallback if push had 0 subs, OR if a partner has
      // daily_report enabled with both channels disabled (never silently drop partner reports)
      const needsFallbackEmail =
        (prefs.notify_via_push && pushDelivered === 0) ||
        (r.role === "partner" && !prefs.notify_via_email && !prefs.notify_via_push);
      if (prefs.notify_via_email || needsFallbackEmail) {
        try {
          await sendDailyReportEmail(r.email, {
            subjectUserEmail: userEmail,
            recipientRole: r.role,
            reportDate,
            overallStatus: report.overall_status,
            executiveSummary: report.executive_summary,
            highConfidenceCount: report.high_confidence_flags.length,
            reviewCount: report.review_recommended.length,
            circumventionCount: report.circumvention_notices.length,
            highlights,
            deferCleanup: true,
          });
          emailsSent++;
        } catch (e) {
          console.warn("Daily report email failed for", r.email, e);
        }
      }
    }
  } finally {
    if (emailsSent > 0 && !opts?.deferSentPurge) {
      const purge = await purgeSentEmails({ delayMs: 2000, retryIfEmpty: true });
      if (!purge.ok) {
        console.warn("Daily report sent-mail purge warning:", purge.error);
      }
    }
  }

  return { emailsSent, pushesSent };
}

/**
 * Send an immediate alert to all linked partners (and optionally the user).
 * Used when the user voluntarily stops logging, tampers with the service,
 * or lowers their strictness level.
 */
export async function dispatchImmediatePartnerAlert(
  userId: number,
  opts: {
    subject: string;
    headline: string;
    detail: string;
    severity?: "high" | "info";
    mandatory?: boolean;
    notifyUserToo?: boolean;
  }
): Promise<{ emailsSent: number; pushesSent: number }> {
  const partners = await getLinkedPartners(userId);
  let emailsSent = 0;
  let pushesSent = 0;

  const recipients: { id: number; email: string; role: "user" | "partner" }[] = [
    ...partners.map((p) => ({ id: p.id, email: p.email, role: "partner" as const })),
  ];

  if (opts.notifyUserToo) {
    const userRow = await queryOne("SELECT id, email FROM users WHERE id = ?", [
      userId,
    ]);
    if (userRow) {
      recipients.push({
        id: Number(userRow.id),
        email: String(userRow.email),
        role: "user",
      });
    }
  }

  try {
    for (const r of recipients) {
      const prefs = await getUserNotificationPrefs(r.id, r.role);
      if (!opts.mandatory && !prefs.immediate_alerts) continue;

      let pushDelivered = 0;
      if (prefs.notify_via_push) {
        try {
          pushDelivered = await sendPushToUser(r.id, {
            title: `Temperance: ${opts.headline}`,
            body: opts.detail.slice(0, 180),
            url: "/dashboard",
            tag: `alert-${Date.now()}`,
          });
          pushesSent += pushDelivered;
        } catch (e) {
          console.warn("Immediate alert push failed for user", r.id, e);
        }
      }

      if (
        prefs.notify_via_email ||
        (opts.mandatory && pushDelivered === 0)
      ) {
        try {
          await sendImmediateAlertEmail(r.email, {
            subject: opts.subject,
            headline: opts.headline,
            detail: opts.detail,
            severity: opts.severity,
            deferCleanup: true,
          });
          emailsSent++;
        } catch (e) {
          console.warn("Immediate alert email failed for", r.email, e);
        }
      }
    }
  } finally {
    if (emailsSent > 0) {
      const purge = await purgeSentEmails({ delayMs: 2000, retryIfEmpty: true });
      if (!purge.ok) {
        console.warn("Immediate alert sent-mail purge warning:", purge.error);
      }
    }
  }

  return { emailsSent, pushesSent };
}
