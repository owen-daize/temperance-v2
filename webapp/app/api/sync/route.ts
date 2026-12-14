import { NextRequest, NextResponse } from "next/server";
import { queryOne, execute, ensureDb } from "@/lib/db";
import { getClient } from "@/lib/db";
import { encrypt } from "@/lib/crypto";

/**
 * Device sync endpoint — the desktop daemon POSTs activity and block data here.
 * Authenticated via device API key.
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

    const deviceId = Number(device.id);
    const userId = Number(device.user_id);

    // Update last seen
    await execute("UPDATE devices SET last_seen = ? WHERE id = ?", [new Date().toISOString(), deviceId]);

    const { activity, blocks, settings, search_queries, whitelist, ai_app_classifications, dominion } = await req.json();

    const client = await ensureDb();

    // Dominion desktop heartbeat: store the latest budget/grace snapshot so the
    // partner dashboard can show live status (not just last-seen).
    if (dominion && typeof dominion === "object") {
      await execute(
        `INSERT INTO dominion_status (device_id, user_id, stats, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(device_id) DO UPDATE SET stats=excluded.stats, updated_at=excluded.updated_at`,
        [deviceId, userId, JSON.stringify(dominion), new Date().toISOString()]
      );
    }

    // Batch sync activity (encrypt domain)
    if (activity && Array.isArray(activity) && activity.length > 0) {
      await client.batch(
        activity.map((a: any) => ({
          sql: "INSERT INTO activity_sync (device_id, timestamp, domain, status, category) VALUES (?, ?, ?, ?, ?)",
          args: [deviceId, a.timestamp, encrypt(a.domain), a.status, a.category || null],
        })),
        "write"
      );
    }

    // Batch sync blocks (encrypt domain, reason)
    if (blocks && Array.isArray(blocks) && blocks.length > 0) {
      await client.batch(
        blocks.map((b: any) => ({
          sql: "INSERT INTO block_sync (device_id, timestamp, domain, reason, match_type, category) VALUES (?, ?, ?, ?, ?, ?)",
          args: [deviceId, b.timestamp, encrypt(b.domain), encrypt(b.reason), b.match_type, b.category || null],
        })),
        "write"
      );
    }

    // Sync search queries (encrypt query, ai_reason)
    if (search_queries && Array.isArray(search_queries) && search_queries.length > 0) {
      await client.batch(
        search_queries.map((sq: any) => ({
          sql: "INSERT INTO search_queries (device_id, timestamp, query, engine, ai_reason, level, action_taken) VALUES (?, ?, ?, ?, ?, ?, ?)",
          args: [deviceId, sq.timestamp, encrypt(sq.query), sq.engine || null, sq.ai_reason ? encrypt(sq.ai_reason) : null, sq.level, sq.action_taken || null],
        })),
        "write"
      );
    }

    // Sync whitelist — replace all entries for this device
    if (whitelist && Array.isArray(whitelist)) {
      const now = new Date().toISOString();
      // Delete old user-whitelisted entries for this device
      await execute("DELETE FROM whitelist_sync WHERE device_id = ? AND source = 'user'", [deviceId]);
      // Insert current whitelist
      if (whitelist.length > 0) {
        await client.batch(
          whitelist.map((item: string) => ({
            sql: `INSERT INTO whitelist_sync (device_id, item, source, updated_at) VALUES (?, ?, 'user', ?)
                  ON CONFLICT(device_id, item) DO UPDATE SET source='user', updated_at=excluded.updated_at`,
            args: [deviceId, encrypt(item), now],
          })),
          "write"
        );
      }
    }

    // Sync AI app classifications (filtered — no system processes)
    if (ai_app_classifications && typeof ai_app_classifications === "object") {
      const now = new Date().toISOString();
      await execute("DELETE FROM ai_app_classifications WHERE device_id = ?", [deviceId]);
      const entries = Object.entries(ai_app_classifications);
      if (entries.length > 0) {
        await client.batch(
          entries.map(([proc, info]: [string, any]) => ({
            sql: `INSERT INTO ai_app_classifications (device_id, proc_name, action, reason, updated_at) VALUES (?, ?, ?, ?, ?)`,
            args: [deviceId, encrypt(proc), info.action, encrypt(info.reason || ""), now],
          })),
          "write"
        );
      }
    }

    // Sync settings
    if (settings && typeof settings === "object") {
      const now = new Date().toISOString();
      const stmts = Object.entries(settings).map(([key, value]) => ({
        sql: `INSERT INTO synced_settings (user_id, device_id, key, value, updated_at)
              VALUES (?, ?, ?, ?, ?)
              ON CONFLICT(user_id, device_id, key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`,
        args: [userId, deviceId, key, String(value), now],
      }));
      if (stmts.length > 0) {
        await client.batch(stmts, "write");
      }
    }

    // Trigger daily score recalculation
    try {
      const host = req.headers.get("host") || "localhost:3000";
      const proto = host.includes("localhost") ? "http" : "https";
      await fetch(`${proto}://${host}/api/score`, {
        method: "POST",
        headers: { "x-api-key": apiKey },
      });
    } catch (e) {
      // Non-critical — score will update on next sync
      console.warn("Score recalc failed:", e);
    }

    // Return partner info so the daemon can sync it locally
    let partnerEmail: string | null = null;
    let partnerLinked = false;
    try {
      const user = await queryOne(
        "SELECT partner_id FROM users WHERE id = ?",
        [userId]
      );
      if (user?.partner_id) {
        partnerLinked = true;
        const partner = await queryOne(
          "SELECT email FROM users WHERE id = ?",
          [Number(user.partner_id)]
        );
        if (partner?.email) {
          partnerEmail = String(partner.email);
        }
      }
    } catch (e) {
      console.warn("Partner lookup failed:", e);
    }

    return NextResponse.json({
      ok: true,
      partner: partnerLinked ? { email: partnerEmail, linked: true } : null,
    });
  } catch (err: any) {
    console.error("Sync error:", err);
    return NextResponse.json({ error: err.message || "Sync failed" }, { status: 500 });
  }
}
