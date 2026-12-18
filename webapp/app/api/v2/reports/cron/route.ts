import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
import { queryAll, queryOne, execute } from "@/lib/db";
import { generateDailyReportForUser, getAiUserSettings, getLocalDateString } from "@/lib/ai-review";
import { dispatchDailyReportNotifications, dispatchImmediatePartnerAlert } from "@/lib/notify";
import { purgeSentEmails } from "@/lib/email";

function getUserLocalHourAndDate(tz: string, now: Date): { hour: number; dateStr: string } {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value || "";
    const hour = Number(get("hour")) % 24;
    const dateStr = `${get("year")}-${get("month")}-${get("day")}`;
    return { hour, dateStr };
  } catch {
    return {
      hour: now.getUTCHours(),
      dateStr: now.toISOString().slice(0, 10),
    };
  }
}

/**
 * GET /api/v2/reports/cron
 *
 * Scheduled daily report dispatcher.
 * Supports two invocation modes:
 *   1. `?hourly=1` (Hourly GitHub Actions / Vercel Pro / cron-job.org):
 *      Matches each user's local `report_hour` in their configured `timezone`
 *      and skips users who already received a report for that local date.
 *   2. Default (Vercel Hobby daily 03:00 UTC fallback):
 *      Generates today's/yesterday's report for every active user who has not
 *      yet received a report for that date.
 */
export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const explicitDate = url.searchParams.get("date");
  const hourlyMode = url.searchParams.get("hourly") === "1";
  const nowUtc = new Date();

  const users = await queryAll(
    `SELECT DISTINCT u.id FROM users u
     JOIN devices d ON d.user_id = u.id
     WHERE d.app_type IS NULL OR d.app_type = 'temperance'`
  );

  const results: any[] = [];
  let totalEmailsSent = 0;

  for (const row of users) {
    const uid = Number(row.id);
    try {
      const settings = await getAiUserSettings(uid);
      const local = getUserLocalHourAndDate(settings.timezone, nowUtc);

      if (hourlyMode && local.hour !== settings.report_hour) {
        continue;
      }

      // Compute the user's own local report date (if it's early morning <06:00 local,
      // report on yesterday's full local day; otherwise report on today's local day).
      const userFallbackDate =
        local.hour < 6
          ? getLocalDateString(settings.timezone, new Date(nowUtc.getTime() - 24 * 60 * 60 * 1000))
          : local.dateStr;

      const targetDate =
        explicitDate && /^\d{4}-\d{2}-\d{2}$/.test(explicitDate)
          ? explicitDate
          : hourlyMode
          ? local.dateStr
          : userFallbackDate;

      // Skip only if a scheduled report was already delivered for this local date
      // AND there are no newer unreviewed events since that delivery.
      if (!explicitDate) {
        const already = await queryOne(
          "SELECT id, emailed_at, pushed_at FROM daily_reports WHERE user_id = ? AND report_date = ? AND (emailed_at IS NOT NULL OR pushed_at IS NOT NULL)",
          [uid, targetDate]
        );
        if (already) {
          const deliveredAt = String(already.emailed_at || already.pushed_at || "");
          const newerUnreviewed = await queryOne(
            "SELECT COUNT(*) as c FROM activity_events WHERE user_id = ? AND reviewed_report_id IS NULL AND created_at > ?",
            [uid, deliveredAt]
          );
          if (Number(newerUnreviewed?.c || 0) === 0) {
            results.push({ userId: uid, skipped: true, reason: "already_delivered", date: targetDate });
            continue;
          }
        }
      }

      const out = await generateDailyReportForUser(uid, targetDate);
      const notif = await dispatchDailyReportNotifications(
        uid,
        out.reportDate,
        out.report,
        { deferSentPurge: true }
      );
      totalEmailsSent += notif.emailsSent;
      const ts = new Date().toISOString();
      await execute(
        "UPDATE daily_reports SET emailed_at = ?, pushed_at = ? WHERE id = ?",
        [
          notif.emailsSent > 0 ? ts : null,
          notif.pushesSent > 0 ? ts : null,
          out.reportId,
        ]
      );
      results.push({
        userId: uid,
        ok: true,
        date: out.reportDate,
        timezone: settings.timezone,
        status: out.report.overall_status,
        model: out.modelUsed,
        ...notif,
      });
    } catch (err: any) {
      const msg = err?.message || "Failed";
      console.error(`Cron daily review failed for user ${uid}:`, err);
      // Never fail silently — alert the accountability partner so broken BYOK keys/endpoints cannot hide activity
      await dispatchImmediatePartnerAlert(uid, {
        subject: "Temperance Daily Review Failed",
        headline: "Daily Accountability Review Could Not Complete",
        detail: `The scheduled daily AI review encountered an error and could not be generated (${msg.slice(0, 180)}). Activity logs remain preserved for up to 14 days once the AI configuration is fixed.`,
        severity: "high",
        mandatory: true,
        notifyUserToo: true,
      }).catch(() => {});
      results.push({ userId: uid, ok: false, error: msg });
    }
  }

  // Enforce global raw-log retention policy:
  // - Purge reviewed raw events older than 48 hours
  // - Purge orphaned unreviewed raw events older than 14 days
  const reviewedCutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
  const unreviewedCutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
  await execute(
    "DELETE FROM activity_events WHERE reviewed_report_id IS NOT NULL AND timestamp < ?",
    [reviewedCutoff]
  ).catch(() => {});
  await execute(
    "DELETE FROM activity_events WHERE reviewed_report_id IS NULL AND timestamp < ?",
    [unreviewedCutoff]
  ).catch(() => {});

  // Single batched Gmail sent-mail purge at the end of the cron run (avoids per-user IMAP sleep)
  await purgeSentEmails({
    delayMs: totalEmailsSent > 0 ? 2000 : 0,
    retryIfEmpty: totalEmailsSent > 0,
  }).catch(() => {});

  return NextResponse.json({
    ok: true,
    mode: hourlyMode ? "hourly_timezone" : "daily_fallback",
    count: results.length,
    results,
  });
}
