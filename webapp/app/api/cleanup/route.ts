import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
import { execute, queryOne } from "@/lib/db";
import { purgeSentEmails } from "@/lib/email";

/**
 * Data retention cleanup — deletes synced data older than 90 days.
 *
 * Called daily via Vercel cron. Protected by CRON_SECRET to prevent
 * unauthorized invocation.
 *
 * Tables purged:
 * - activity_sync (DNS query logs)
 * - block_sync (block events)
 * - search_queries (search monitoring logs)
 * - daily_scores (older than 1 year)
 */
const RETENTION_DAYS = 90;
const SCORE_RETENTION_DAYS = 365;

export async function GET(req: Request) {
  // Verify cron secret to prevent unauthorized calls (fail closed if CRON_SECRET is unset)
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const scoreCutoff = new Date(Date.now() - SCORE_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const results: Record<string, number> = {};

  try {
    // Count before deleting for logging
    for (const table of ["activity_sync", "block_sync", "search_queries"] as const) {
      const row = await queryOne(
        `SELECT COUNT(*) as c FROM ${table} WHERE timestamp < ?`,
        [cutoff]
      );
      const count = Number(row?.c ?? 0);
      if (count > 0) {
        await execute(`DELETE FROM ${table} WHERE timestamp < ?`, [cutoff]);
        results[table] = count;
      }
    }

    // Scores: keep for 1 year
    const scoreRow = await queryOne(
      "SELECT COUNT(*) as c FROM daily_scores WHERE date < ?",
      [scoreCutoff.split("T")[0]]
    );
    const scoreCount = Number(scoreRow?.c ?? 0);
    if (scoreCount > 0) {
      await execute("DELETE FROM daily_scores WHERE date < ?", [scoreCutoff.split("T")[0]]);
      results["daily_scores"] = scoreCount;
    }

    // Diagnostic bundles: delete expired bundle data, keep metadata for audit trail
    const expiredRow = await queryOne(
      "SELECT COUNT(*) as c FROM diagnostic_bundles WHERE expires_at < ? AND bundle_data IS NOT NULL",
      [new Date().toISOString()]
    );
    const expiredCount = Number(expiredRow?.c ?? 0);
    if (expiredCount > 0) {
      await execute(
        "UPDATE diagnostic_bundles SET bundle_data = NULL, status = 'expired' WHERE expires_at < ? AND bundle_data IS NOT NULL",
        [new Date().toISOString()]
      );
      results["diagnostic_bundles_expired"] = expiredCount;
    }

    // Temperance v2 raw activity events:
    // - Purge REVIEWED raw events older than 48 hours
    // - Preserve UNREVIEWED offline-buffered events for up to 14 days so late syncs are never lost
    const reviewedCutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const unreviewedCutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
    const reviewedRow = await queryOne(
      "SELECT COUNT(*) as c FROM activity_events WHERE reviewed_report_id IS NOT NULL AND timestamp < ?",
      [reviewedCutoff]
    );
    const reviewedCount = Number(reviewedRow?.c ?? 0);
    if (reviewedCount > 0) {
      await execute(
        "DELETE FROM activity_events WHERE reviewed_report_id IS NOT NULL AND timestamp < ?",
        [reviewedCutoff]
      );
      results["activity_events_reviewed"] = reviewedCount;
    }
    const orphanRow = await queryOne(
      "SELECT COUNT(*) as c FROM activity_events WHERE reviewed_report_id IS NULL AND timestamp < ?",
      [unreviewedCutoff]
    );
    const orphanCount = Number(orphanRow?.c ?? 0);
    if (orphanCount > 0) {
      await execute(
        "DELETE FROM activity_events WHERE reviewed_report_id IS NULL AND timestamp < ?",
        [unreviewedCutoff]
      );
      results["activity_events_orphaned_14d"] = orphanCount;
    }

    // Safety-net sweep: permanently purge any lingering sent emails from Gmail
    const mailPurge = await purgeSentEmails({ delayMs: 0, retryIfEmpty: false });
    if (mailPurge.ok) {
      results["gmail_sent_purged"] = mailPurge.purgedSent + mailPurge.purgedAllMail;
      results["gmail_trash_expunged"] = mailPurge.purgedTrash;
    }

    console.log("Data retention cleanup:", results);
    return NextResponse.json({ ok: true, deleted: results, cutoff });
  } catch (err: any) {
    console.error("Cleanup error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
