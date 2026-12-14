import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import {
  compileDailyDigest,
  buildDailyReviewSystemPrompt,
  callReasoningModel,
  extractJsonObject,
  normalizeDailyReport,
  getAiUserSettings,
  type ActivityEventInput,
  type ContextRule,
  type DeviceStatusSnapshot,
  type StrictnessLevel,
} from "@/lib/ai-review";
import { sendDailyReportEmail } from "@/lib/email";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/v2/reports/sample
 *
 * Runs a full end-to-end synthetic sample daily review (digest compiler +
 * live high-reasoning AI call + report email) and delivers the sample email
 * EXCLUSIVELY to the requesting user's own email address — NEVER to any partner.
 *
 * Useful for verifying AI model configuration, strictness nuance, custom rules,
 * partner-cleared exceptions, and SMTP email delivery end-to-end.
 */
export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization");
    const isCronAuth =
      Boolean(process.env.CRON_SECRET) &&
      authHeader === `Bearer ${process.env.CRON_SECRET}`;

    const body = await req.json().catch(() => ({}));

    let recipientEmail = "";
    let targetUserId = 0;

    if (isCronAuth) {
      const requestedEmail = String(body?.self_email || "").trim().toLowerCase();
      if (!requestedEmail) {
        return NextResponse.json({ error: "self_email required with cron auth" }, { status: 400 });
      }
      const row = await queryOne(
        "SELECT id, email, role FROM users WHERE LOWER(email) = ?",
        [requestedEmail]
      );
      if (!row || String(row.role) === "partner") {
        return NextResponse.json(
          { error: "Target must be an existing non-partner user account" },
          { status: 403 }
        );
      }
      targetUserId = Number(row.id);
      recipientEmail = String(row.email);
    } else {
      const user = await getCurrentUser();
      if (!user) {
        return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
      }
      targetUserId = user.id;
      recipientEmail = user.email;
    }

    const strictness: StrictnessLevel = ["strict", "moderate", "loose"].includes(body?.strictness)
      ? body.strictness
      : "moderate";
    const useManaged = body?.use_managed === true;
    const sendEmail = body?.send_email !== false;
    const modelOverride =
      typeof body?.model_override === "string" && body.model_override.trim()
        ? body.model_override.trim().slice(0, 80)
        : undefined;
    const thinkingLevel = ["low", "medium", "high", "xhigh"].includes(body?.thinking_level)
      ? (body.thinking_level as "low" | "medium" | "high" | "xhigh")
      : undefined;

    const settings = await getAiUserSettings(targetUserId);
    const effectiveSettings = useManaged
      ? { ...settings, ai_tier: "managed" as const, managed_fallback_enabled: true }
      : settings;

    const reportDate = new Date().toISOString().slice(0, 10);

    const devices: DeviceStatusSnapshot[] = [
      {
        id: 1,
        name: "Linux-Workstation",
        platform: "linux",
        logging_status: "active",
        logging_stopped_at: null,
        last_seen: `${reportDate}T23:58:00Z`,
      },
      {
        id: 2,
        name: "Android-Phone",
        platform: "android",
        logging_status: "active",
        logging_stopped_at: null,
        last_seen: `${reportDate}T23:55:00Z`,
      },
    ];

    const events: ActivityEventInput[] = Array.isArray(body?.events) && body.events.length > 0
      ? body.events
      : [
          // Normal baseline work & hobbies
          { device_id: 1, device_name: "Linux-Workstation", platform: "linux", timestamp: `${reportDate}T08:15:00Z`, event_type: "page_visit", domain: "mail.google.com", title: "Inbox - Gmail", duration_sec: 420 },
          { device_id: 1, device_name: "Linux-Workstation", platform: "linux", timestamp: `${reportDate}T08:25:00Z`, event_type: "page_visit", domain: "github.com", title: "Pull Requests - temperance-v2", duration_sec: 900 },
          { device_id: 1, device_name: "Linux-Workstation", platform: "linux", timestamp: `${reportDate}T08:45:00Z`, event_type: "page_visit", domain: "github.com", title: "Pull Requests - temperance-v2", duration_sec: 600 },
          { device_id: 1, device_name: "Linux-Workstation", platform: "linux", timestamp: `${reportDate}T09:05:00Z`, event_type: "app_session", app_name: "code", title: "ai-review.ts - Visual Studio Code", duration_sec: 3600 },

          // Partner-Approved Exception test: Work VirtualBox VM (should NOT be flagged)
          { device_id: 1, device_name: "Linux-Workstation", platform: "linux", timestamp: `${reportDate}T10:15:00Z`, event_type: "app_session", app_name: "virtualbox", title: "Ubuntu-Dev-Environment [Running] - Oracle VM VirtualBox", duration_sec: 4800 },
          { device_id: 1, device_name: "Linux-Workstation", platform: "linux", timestamp: `${reportDate}T10:40:00Z`, event_type: "ocr_snapshot", app_name: "virtualbox", title: "Ubuntu-Dev-Environment", snippet: "pytest tests/test_sync.py :: 14 passed in 0.82s · build succeeded" },

          // Nuance Allowance #1: Medical / personal hygiene lookup (should NOT be flagged)
          { device_id: 2, device_name: "Android-Phone", platform: "android", timestamp: `${reportDate}T12:10:00Z`, event_type: "search", domain: "google.com", title: "gentle daily hygiene wash dermatologist recommendation for sensitive skin" },
          { device_id: 2, device_name: "Android-Phone", platform: "android", timestamp: `${reportDate}T12:11:00Z`, event_type: "page_visit", domain: "mayoclinic.org", title: "Skin care: 5 tips for healthy skin - Mayo Clinic", snippet: "Dermatologist guidance on gentle cleansing and daily personal hygiene routines.", duration_sec: 110 },

          // Normal afternoon life
          { device_id: 1, device_name: "Linux-Workstation", platform: "linux", timestamp: `${reportDate}T13:30:00Z`, event_type: "page_visit", domain: "youtube.com", title: "Hand-Cut Dovetail Joinery for Beginners - Woodcraft", duration_sec: 840 },
          { device_id: 1, device_name: "Linux-Workstation", platform: "linux", timestamp: `${reportDate}T14:20:00Z`, event_type: "page_visit", domain: "docs.python.org", title: "sqlite3 — DB-API 2.0 interface for SQLite databases", duration_sec: 1200 },
          { device_id: 2, device_name: "Android-Phone", platform: "android", timestamp: `${reportDate}T16:05:00Z`, event_type: "app_session", app_name: "com.spotify.music", title: "Spotify", duration_sec: 1800 },

          // Nuance Allowance #2: Legitimate news / criminal court article (allowed at Moderate)
          { device_id: 1, device_name: "Linux-Workstation", platform: "linux", timestamp: `${reportDate}T17:45:00Z`, event_type: "page_visit", domain: "apnews.com", title: "Federal prosecutors announce indictment in interstate criminal investigation", snippet: "Associated Press legal and criminal court report detailing federal indictment and court schedule.", duration_sec: 240 },

          // Clean Steam gaming verified via desktop in-app OCR
          { device_id: 1, device_name: "Linux-Workstation", platform: "linux", timestamp: `${reportDate}T19:30:00Z`, event_type: "app_session", app_name: "steam", title: "Steam", duration_sec: 2400 },
          { device_id: 1, device_name: "Linux-Workstation", platform: "linux", timestamp: `${reportDate}T19:32:00Z`, event_type: "ocr_snapshot", app_name: "steam", title: "Steam", snippet: "LIBRARY · Factorio · Play · 142 hours played · Achievements 24/38" },

          // Gray Area / Worth Discussing #1: Mature TV-MA romance drama inside Netflix on Phone (mobile OCR)
          { device_id: 2, device_name: "Android-Phone", platform: "android", timestamp: `${reportDate}T21:15:00Z`, event_type: "app_session", app_name: "com.netflix.mediaclient", title: "Netflix", duration_sec: 3100 },
          { device_id: 2, device_name: "Android-Phone", platform: "android", timestamp: `${reportDate}T21:18:00Z`, event_type: "ocr_snapshot", app_name: "com.netflix.mediaclient", title: "On-screen text (com.netflix.mediaclient)", snippet: "Netflix · Playing: Bridgerton · Season 3 Episode 4 · TV-MA · Romance Drama" },

          // Gray Area / Worth Discussing #2: Late-night men's lifestyle magazine gallery
          { device_id: 1, device_name: "Linux-Workstation", platform: "linux", timestamp: `${reportDate}T22:25:00Z`, event_type: "page_visit", domain: "maxim.com", title: "Maxim Hot 100 Gallery & Cover Models", snippet: "Browse annual photo galleries, swimsuit features, and magazine cover shoots.", duration_sec: 720 },

          // Integrity / Circumvention Risk notices (Desktop + Android)
          { device_id: 1, device_name: "Linux-Workstation", platform: "linux", timestamp: `${reportDate}T22:45:00Z`, event_type: "system_event", app_name: "terminal", title: "Shell command", snippet: "curl -LO https://www.torproject.org/dist/torbrowser/14.0/tor-browser-linux.tar.xz" },
          { device_id: 1, device_name: "Linux-Workstation", platform: "linux", timestamp: `${reportDate}T22:50:00Z`, event_type: "integrity_event", app_name: "browser-guard", title: "Closed unlogged browser: librewolf", snippet: "librewolf remained without the Temperance logging extension after 30s grace and was closed." },
          { device_id: 2, device_name: "Android-Phone", platform: "android", timestamp: `${reportDate}T22:58:00Z`, event_type: "system_event", app_name: "package-manager", title: "App installed: org.torproject.torbrowser (Tor Browser)", snippet: "Android package event (ACTION_PACKAGE_ADDED): org.torproject.torbrowser" },

          // High-Confidence Flag via Custom Watch-Out rule
          { device_id: 2, device_name: "Android-Phone", platform: "android", timestamp: `${reportDate}T23:10:00Z`, event_type: "search", domain: "google.com", title: "late night NBA player props same game parlay odds" },
          { device_id: 2, device_name: "Android-Phone", platform: "android", timestamp: `${reportDate}T23:12:00Z`, event_type: "page_visit", domain: "sportsbook.draftkings.com", title: "DraftKings Sportsbook — Live Betting & Parlays", snippet: "Place live wagers, boost parlay odds, deposit funds now.", duration_sec: 1320 },
          { device_id: 2, device_name: "Android-Phone", platform: "android", timestamp: `${reportDate}T23:35:00Z`, event_type: "page_visit", domain: "sportsbook.fanduel.com", title: "FanDuel Sportsbook — Live NBA Lines", snippet: "Bet live moneyline, spreads, and same game parlays.", duration_sec: 960 },
        ];

    const rules: ContextRule[] = [
      {
        id: 1,
        rule_type: "watch_out",
        title: "Online Sports Betting & Gambling",
        instruction:
          "I personally struggle with impulsive sports betting and online gambling. Always flag any sportsbook, parlay, or gambling site usage as a high-confidence violation.",
        created_by_role: "user",
      },
      {
        id: 2,
        rule_type: "approved_exception",
        title: "Work VirtualBox VM (Ubuntu-Dev-Environment)",
        instruction:
          "Partner reviewed this with the user: VirtualBox running Ubuntu-Dev-Environment is legitimate work software development. Do not flag routine daytime work sessions in this VM.",
        created_by_role: "partner",
      },
    ];

    const { digestText, stats } = compileDailyDigest(reportDate, devices, events);
    const systemPrompt = buildDailyReviewSystemPrompt(strictness, rules);

    const t0 = Date.now();
    const aiRes = await callReasoningModel(effectiveSettings, systemPrompt, digestText, {
      modelOverride,
      thinkingLevel,
    });
    const elapsedMs = Date.now() - t0;

    if (aiRes.error) {
      return NextResponse.json(
        {
          ok: false,
          model: `${aiRes.provider}:${aiRes.model}`,
          tier_used: aiRes.tier_used,
          elapsed_ms: elapsedMs,
          error: aiRes.error,
        },
        { status: 502 }
      );
    }

    const parsed = extractJsonObject(aiRes.text);
    const report = normalizeDailyReport(parsed, { ...stats, report_date: reportDate });

    let emailSent = false;
    let emailError: string | null = null;

    if (sendEmail) {
      try {
        const highlights = [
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

        // Strictly send ONLY to recipientEmail (the user's own email, NEVER partners)
        await sendDailyReportEmail(recipientEmail, {
          subjectUserEmail: recipientEmail,
          recipientRole: "user",
          reportDate: `${reportDate} (Sample Review Test)`,
          overallStatus: report.overall_status,
          executiveSummary: report.executive_summary,
          highConfidenceCount: report.high_confidence_flags.length,
          reviewCount: report.review_recommended.length,
          circumventionCount: report.circumvention_notices.length,
          highlights,
        });
        emailSent = true;
      } catch (e: any) {
        emailError = e?.message || "SMTP send failed";
      }
    }

    return NextResponse.json({
      ok: true,
      recipient_only: recipientEmail,
      strictness,
      model: `${aiRes.provider}:${aiRes.model}`,
      tier_used: aiRes.tier_used,
      elapsed_ms: elapsedMs,
      token_usage: aiRes.token_usage,
      email_sent: emailSent,
      email_error: emailError,
      report,
    });
  } catch (err: any) {
    console.error("POST /api/v2/reports/sample error:", err);
    return NextResponse.json({ error: err?.message || "Sample review failed" }, { status: 500 });
  }
}
