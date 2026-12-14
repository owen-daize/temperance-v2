import { NextRequest, NextResponse } from "next/server";
import { queryOne, queryAll, execute, ensureDb } from "@/lib/db";
import { decrypt } from "@/lib/crypto";

/**
 * Daily lifestyle score calculator.
 *
 * Score ranges from 0-100. Factors:
 * - Blocked content access (negative impact)
 * - Ratio of safe vs blocked activity
 * - Time patterns (late night activity = lower score)
 * - Gradual change (score moves slowly, max 10 points per day)
 *
 * Called after sync to recalculate today's score.
 */
export async function POST(req: NextRequest) {
  try {
    const apiKey = req.headers.get("x-api-key");
    if (!apiKey) {
      return NextResponse.json({ error: "Missing API key" }, { status: 401 });
    }

    const device = await queryOne("SELECT id, user_id FROM devices WHERE api_key = ?", [apiKey]);
    if (!device) {
      return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
    }

    const userId = Number(device.user_id);
    const today = new Date().toISOString().split("T")[0];
    const todayStart = today + "T00:00:00";
    const todayEnd = today + "T23:59:59";

    // Get all device IDs for this user
    const devices = await queryAll("SELECT id FROM devices WHERE user_id = ?", [userId]);
    const deviceIds = devices.map((d) => Number(d.id));
    if (deviceIds.length === 0) {
      return NextResponse.json({ score: 50 });
    }

    const placeholders = deviceIds.map(() => "?").join(",");

    // Count today's activity
    const safeRow = await queryOne(
      `SELECT COUNT(*) as c FROM activity_sync WHERE device_id IN (${placeholders}) AND timestamp >= ? AND timestamp <= ? AND status = 'safe'`,
      [...deviceIds, todayStart, todayEnd]
    );
    const safeCount = Number(safeRow?.c ?? 0);

    const blockedRow = await queryOne(
      `SELECT COUNT(*) as c FROM activity_sync WHERE device_id IN (${placeholders}) AND timestamp >= ? AND timestamp <= ? AND status IN ('blocked', 'ai-blocked', 'search-blocked')`,
      [...deviceIds, todayStart, todayEnd]
    );
    const blockedCount = Number(blockedRow?.c ?? 0);

    const blockEntries = await queryOne(
      `SELECT COUNT(*) as c FROM block_sync WHERE device_id IN (${placeholders}) AND timestamp >= ? AND timestamp <= ?`,
      [...deviceIds, todayStart, todayEnd]
    );
    const blockCount = Number(blockEntries?.c ?? 0);

    // Count SmartWatch blocks specifically (more severe)
    const swBlocks = await queryOne(
      `SELECT COUNT(*) as c FROM block_sync WHERE device_id IN (${placeholders}) AND timestamp >= ? AND timestamp <= ? AND match_type = 'smartwatch'`,
      [...deviceIds, todayStart, todayEnd]
    );
    const smartwatchBlockCount = Number(swBlocks?.c ?? 0);

    // Count search warnings/blocks
    const searchBlocks = await queryOne(
      `SELECT COUNT(*) as c FROM block_sync WHERE device_id IN (${placeholders}) AND timestamp >= ? AND timestamp <= ? AND match_type = 'search-monitor'`,
      [...deviceIds, todayStart, todayEnd]
    );
    const searchBlockCount = Number(searchBlocks?.c ?? 0);

    // Count app monitor flags
    const appFlags = await queryOne(
      `SELECT COUNT(*) as c FROM block_sync WHERE device_id IN (${placeholders}) AND timestamp >= ? AND timestamp <= ? AND match_type = 'app-monitor'`,
      [...deviceIds, todayStart, todayEnd]
    );
    const appFlagCount = Number(appFlags?.c ?? 0);

    // Categorize safe activity as productive vs unproductive
    // Productive: work, education, development, documentation, finance
    // Unproductive: social media, entertainment, news, shopping, forums
    const PRODUCTIVE_PATTERNS = [
      'github.com', 'gitlab.com', 'stackoverflow.com', 'stackexchange.com',
      'docs.', 'developer.', 'learn.', 'edu', 'wiki', 'arxiv.org',
      'notion.so', 'figma.com', 'slack.com', 'zoom.us', 'teams.microsoft',
      'drive.google', 'docs.google', 'sheets.google', 'office.com',
      'coursera.org', 'udemy.com', 'khanacademy.org', 'edx.org',
      'linkedin.com', 'indeed.com', 'glassdoor.com',
      'vercel.com', 'netlify.com', 'heroku.com', 'aws.amazon',
      'proton.me', 'protonmail.com', 'gmail.com', 'outlook.com',
    ];
    const UNPRODUCTIVE_PATTERNS = [
      'reddit.com', 'facebook.com', 'instagram.com', 'twitter.com', 'x.com',
      'tiktok.com', 'snapchat.com', 'tumblr.com', 'pinterest.com',
      'youtube.com', 'netflix.com', 'twitch.tv', 'hulu.com', 'disneyplus.com',
      'amazon.com', 'ebay.com', 'etsy.com', 'aliexpress.com',
      'kijiji.ca', 'craigslist.org', 'marketplace.facebook',
      'buzzfeed.com', 'tmz.com', 'dailymail.co',
      'imgur.com', '9gag.com', 'ifunny.co',
    ];

    const safeActivities = await queryAll(
      `SELECT domain FROM activity_sync WHERE device_id IN (${placeholders}) AND timestamp >= ? AND timestamp <= ? AND status = 'safe'`,
      [...deviceIds, todayStart, todayEnd]
    );

    let productiveCount = 0;
    let unproductiveCount = 0;
    for (const row of safeActivities) {
      const d = decrypt(String(row.domain)).toLowerCase();
      if (PRODUCTIVE_PATTERNS.some(p => d.includes(p))) {
        productiveCount++;
      } else if (UNPRODUCTIVE_PATTERNS.some(p => d.includes(p))) {
        unproductiveCount++;
      }
      // Neutral sites (search engines, misc) don't count either way
    }

    // Late-night activity penalty (10pm - 5am)
    const lateNightRow = await queryOne(
      `SELECT COUNT(*) as c FROM activity_sync WHERE device_id IN (${placeholders}) AND timestamp >= ? AND timestamp <= ? AND (
        CAST(substr(timestamp, 12, 2) AS INTEGER) >= 22 OR CAST(substr(timestamp, 12, 2) AS INTEGER) < 5
      )`,
      [...deviceIds, todayStart, todayEnd]
    );
    const lateNightCount = Number(lateNightRow?.c ?? 0);

    // Calculate raw score
    let rawScore = 85; // Start with a good baseline

    // Penalty for blocks (each block reduces score)
    rawScore -= blockCount * 3;
    rawScore -= smartwatchBlockCount * 5; // AI blocks are more significant
    rawScore -= searchBlockCount * 8;     // Search blocks indicate intent
    rawScore -= appFlagCount * 10;        // Flagged apps are very concerning

    // Time online penalty: high volume of activity suggests excessive screen time
    // More than 200 page visits is heavy usage, more than 400 is excessive
    const totalActivity = safeCount + blockedCount;
    if (totalActivity > 400) rawScore -= 10;
    else if (totalActivity > 200) rawScore -= 5;

    // Productive vs unproductive ratio
    const categorizedTotal = productiveCount + unproductiveCount;
    if (categorizedTotal > 10) {
      const productiveRatio = productiveCount / categorizedTotal;
      if (productiveRatio > 0.7) rawScore += 8;       // Mostly productive
      else if (productiveRatio > 0.4) rawScore += 3;   // Balanced
      else rawScore -= 5;                               // Mostly unproductive
    }

    // Bonus for clean browsing (no blocks at all)
    if (totalActivity > 0) {
      const safeRatio = safeCount / totalActivity;
      if (safeRatio > 0.99) rawScore += 10;
      else if (safeRatio > 0.95) rawScore += 5;
    }

    // Late-night penalty
    if (lateNightCount > 20) rawScore -= 8;
    else if (lateNightCount > 5) rawScore -= 3;

    // If no activity at all today, keep neutral
    if (totalActivity === 0 && blockCount === 0) {
      rawScore = 75;
    }

    // Clamp raw score
    rawScore = Math.max(0, Math.min(100, rawScore));

    // Get yesterday's score for gradual change
    const yesterdayRow = await queryOne(
      "SELECT score FROM daily_scores WHERE user_id = ? AND date < ? ORDER BY date DESC LIMIT 1",
      [userId, today]
    );
    const prevScore = yesterdayRow ? Number(yesterdayRow.score) : 50;

    // Gradual change: max 10 points per day
    let finalScore = rawScore;
    const diff = rawScore - prevScore;
    if (Math.abs(diff) > 10) {
      finalScore = prevScore + (diff > 0 ? 10 : -10);
    }
    finalScore = Math.max(0, Math.min(100, finalScore));

    // Build breakdown
    const breakdown = JSON.stringify({
      safe_activity: safeCount,
      blocked_activity: blockedCount,
      dns_blocks: blockCount - smartwatchBlockCount - searchBlockCount - appFlagCount,
      smartwatch_blocks: smartwatchBlockCount,
      search_blocks: searchBlockCount,
      app_flags: appFlagCount,
      productive: productiveCount,
      unproductive: unproductiveCount,
      late_night: lateNightCount,
      total_activity: totalActivity,
      raw_score: rawScore,
      prev_score: prevScore,
    });

    // Upsert today's score
    await execute(
      `INSERT INTO daily_scores (user_id, date, score, breakdown, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, date) DO UPDATE SET score=excluded.score, breakdown=excluded.breakdown`,
      [userId, today, finalScore, breakdown, new Date().toISOString()]
    );

    return NextResponse.json({ score: finalScore, breakdown });
  } catch (err: any) {
    console.error("Score calculation error:", err);
    return NextResponse.json({ error: err.message || "Score failed" }, { status: 500 });
  }
}
