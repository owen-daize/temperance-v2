import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
import { queryAll, execute } from "@/lib/db";
import { generateDailyReportForUser } from "@/lib/ai-review";
import { dispatchDailyReportNotifications } from "@/lib/notify";

/**
 * GET /api/v2/reports/cron
 *
 * Daily scheduled endpoint (called by Vercel Cron or an external scheduler
 * with `Authorization: Bearer $CRON_SECRET`).
 *
 * Reviews the day's logged activity for every active Temperance user across
 * all their linked devices, generates one daily report per user, and sends
 * Email and/or Push notifications to both the user and their partner.
 */
export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Review yesterday (UTC) if running early morning, or today if running late evening
  const url = new URL(req.url);
  const explicitDate = url.searchParams.get("date");
  const nowUtc = new Date();
  const defaultDate =
    nowUtc.getUTCHours() < 12
      ? new Date(nowUtc.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      : nowUtc.toISOString().slice(0, 10);
  const reportDate =
    explicitDate && /^\d{4}-\d{2}-\d{2}$/.test(explicitDate)
      ? explicitDate
      : defaultDate;

  const users = await queryAll(
    `SELECT DISTINCT u.id FROM users u
     JOIN devices d ON d.user_id = u.id
     WHERE d.app_type IS NULL OR d.app_type = 'temperance'`
  );

  const results: any[] = [];
  for (const row of users) {
    const uid = Number(row.id);
    try {
      const out = await generateDailyReportForUser(uid, reportDate);
      const notif = await dispatchDailyReportNotifications(
        uid,
        out.reportDate,
        out.report
      );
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
        status: out.report.overall_status,
        model: out.modelUsed,
        ...notif,
      });
    } catch (err: any) {
      console.error(`Cron daily review failed for user ${uid}:`, err);
      results.push({ userId: uid, ok: false, error: err?.message || "Failed" });
    }
  }

  return NextResponse.json({ ok: true, report_date: reportDate, count: results.length, results });
}
