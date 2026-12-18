import { NextRequest, NextResponse } from "next/server";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
import { getCurrentUser, getMonitoredUsers } from "@/lib/auth";
import { queryAll, queryOne, execute } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import { generateDailyReportForUser, getAiUserSettings, getLocalDateString } from "@/lib/ai-review";
import { dispatchDailyReportNotifications } from "@/lib/notify";
import { checkRateLimit } from "@/lib/rate-limit";

/** Resolve which userId the authenticated session is allowed to read reports for. */
async function resolveTargetUserId(
  currentUser: { id: number; role: string },
  requestedUserId?: number | null
): Promise<number | null> {
  if (currentUser.role !== "partner") {
    return currentUser.id;
  }
  const monitored = await getMonitoredUsers(currentUser.id);
  const legacy = await queryAll("SELECT id, email FROM users WHERE partner_id = ?", [
    currentUser.id,
  ]);
  for (const r of legacy) {
    const id = Number(r.id);
    if (!monitored.some((m) => m.id === id)) {
      monitored.push({ id, email: String(r.email) });
    }
  }
  if (monitored.length === 0) return null;
  if (requestedUserId && monitored.some((m) => m.id === requestedUserId)) {
    return requestedUserId;
  }
  return monitored[0].id;
}

/**
 * GET /api/v2/reports?viewUser=<id>&limit=14
 * Returns decrypted daily reports along with user/partner notes on flagged items.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const viewUser = searchParams.get("viewUser")
      ? Number(searchParams.get("viewUser"))
      : null;
    const limit = Math.min(60, Math.max(1, Number(searchParams.get("limit") || 14)));

    const targetUserId = await resolveTargetUserId(user, viewUser);
    if (!targetUserId) {
      return NextResponse.json({ reports: [] });
    }

    const rows = await queryAll(
      `SELECT * FROM daily_reports
       WHERE user_id = ?
       ORDER BY report_date DESC
       LIMIT ?`,
      [targetUserId, limit]
    );

    const reportIds = rows.map((r) => Number(r.id));
    let notesByReport: Record<number, any[]> = {};

    if (reportIds.length > 0) {
      const ph = reportIds.map(() => "?").join(",");
      const noteRows = await queryAll(
        `SELECT n.*, u.email as author_email
         FROM report_item_notes n
         LEFT JOIN users u ON u.id = n.author_id
         WHERE n.report_id IN (${ph})
         ORDER BY n.created_at ASC`,
        reportIds
      );
      for (const n of noteRows) {
        const rid = Number(n.report_id);
        notesByReport[rid] = notesByReport[rid] || [];
        notesByReport[rid].push({
          id: Number(n.id),
          item_id: String(n.item_id),
          author_role: String(n.author_role),
          author_email: String(n.author_email || ""),
          note_type: String(n.note_type),
          note_text: decrypt(String(n.note_text || "")),
          created_at: String(n.created_at),
        });
      }
    }

    const reports = rows.map((r) => {
      let parsed: any = {};
      try {
        parsed = JSON.parse(decrypt(String(r.report_json || "{}")));
      } catch {
        parsed = {};
      }
      return {
        id: Number(r.id),
        report_date: String(r.report_date),
        status: String(r.status),
        strictness_level: String(r.strictness_level),
        summary: decrypt(String(r.summary || "")),
        model_used: String(r.model_used || ""),
        ai_tier: String(r.ai_tier || "byok"),
        created_at: String(r.created_at),
        data: parsed,
        notes: notesByReport[Number(r.id)] || [],
      };
    });

    return NextResponse.json({ reports });
  } catch (err: any) {
    console.error("GET /api/v2/reports error:", err);
    return NextResponse.json({ error: err?.message || "Failed" }, { status: 500 });
  }
}

/**
 * POST /api/v2/reports
 * Run a daily review on demand for the authenticated user (or via CRON_SECRET for all users).
 * Body (optional): { report_date?: "YYYY-MM-DD", notify?: boolean }
 */
export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization");
    const isCron =
      Boolean(process.env.CRON_SECRET) &&
      authHeader === `Bearer ${process.env.CRON_SECRET}`;

    const body = await req.json().catch(() => ({}));
    const reportDate =
      typeof body?.report_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.report_date)
        ? body.report_date
        : new Date().toISOString().slice(0, 10);
    const shouldNotify = body?.notify !== false;

    if (isCron) {
      // Run daily review for every user who has at least one Temperance device
      const userRows = await queryAll(
        `SELECT DISTINCT u.id FROM users u
         JOIN devices d ON d.user_id = u.id
         WHERE d.app_type IS NULL OR d.app_type = 'temperance'`
      );
      const results: any[] = [];
      for (const u of userRows) {
        const uid = Number(u.id);
        try {
          const out = await generateDailyReportForUser(uid, reportDate);
          if (shouldNotify) {
            const notif = await dispatchDailyReportNotifications(
              uid,
              out.reportDate,
              out.report
            );
            const now = new Date().toISOString();
            await execute(
              "UPDATE daily_reports SET emailed_at = ?, pushed_at = ? WHERE id = ?",
              [
                notif.emailsSent > 0 ? now : null,
                notif.pushesSent > 0 ? now : null,
                out.reportId,
              ]
            );
          }
          results.push({ userId: uid, ok: true, status: out.report.overall_status });
        } catch (err: any) {
          results.push({ userId: uid, ok: false, error: err?.message || "Error" });
        }
      }
      return NextResponse.json({ ok: true, report_date: reportDate, results });
    }

    // Authenticated user running an on-demand review
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    // Prevent runaway manual AI calls (4/day on Managed Gemini, 12/day on BYOK)
    const userSettings = await getAiUserSettings(user.id);
    const maxManual = userSettings.ai_tier === "managed" ? 4 : 12;
    const rl = await checkRateLimit(`manual-report:${user.id}`, maxManual, 86400);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: `Daily manual review limit (${maxManual}/day) reached. Your scheduled daily review will still run automatically.`,
        },
        { status: 429 }
      );
    }

    // Use the user's own local date and reject future dates (prevents sweeping events into a future hidden report)
    const localToday = getLocalDateString(userSettings.timezone);
    const requestedDate =
      typeof body?.report_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.report_date)
        ? body.report_date
        : localToday;
    if (requestedDate > localToday) {
      return NextResponse.json(
        { error: "Cannot generate a daily report for a future date." },
        { status: 400 }
      );
    }

    // Regular users cannot suppress partner notifications (`notify: false` is cron-only)
    const out = await generateDailyReportForUser(user.id, requestedDate);
    const notif = await dispatchDailyReportNotifications(user.id, out.reportDate, out.report);
    // Note: intentionally do NOT set `emailed_at`/`pushed_at` on manual on-demand runs so the
    // scheduled nightly cron still reviews any later evening activity on the same date.

    return NextResponse.json({
      ok: true,
      report_id: out.reportId,
      report_date: out.reportDate,
      model_used: out.modelUsed,
      ai_tier: out.aiTier,
      report: out.report,
      notifications: notif,
    });
  } catch (err: any) {
    console.error("POST /api/v2/reports error:", err);
    return NextResponse.json({ error: err?.message || "Review failed" }, { status: 500 });
  }
}
