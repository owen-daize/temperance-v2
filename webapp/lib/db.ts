/**
 * Temperance Web — Database layer (Turso / libsql).
 *
 * Uses a hosted SQLite-compatible database via Turso.
 * All operations are async since they go over HTTP.
 */

import { createClient, type Client, type Row } from "@libsql/client";

let _client: Client | null = null;

export function getClient(): Client {
  if (!_client) {
    _client = createClient({
      url: process.env.TURSO_DATABASE_URL!,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });
  }
  return _client;
}

let _initialized = false;

export async function ensureDb(): Promise<Client> {
  const client = getClient();
  if (!_initialized) {
    await initDb(client);
    _initialized = true;
  }
  return client;
}

async function initDb(client: Client) {
  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      email         TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role          TEXT NOT NULL DEFAULT 'user',
      created_at    TEXT NOT NULL,
      partner_id    INTEGER REFERENCES users(id),
      email_verified INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS devices (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id),
      name       TEXT NOT NULL,
      api_key    TEXT UNIQUE NOT NULL,
      last_seen  TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS synced_settings (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id   INTEGER NOT NULL REFERENCES users(id),
      device_id INTEGER REFERENCES devices(id),
      key       TEXT NOT NULL,
      value     TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, device_id, key)
    );

    CREATE TABLE IF NOT EXISTS activity_sync (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id INTEGER NOT NULL REFERENCES devices(id),
      timestamp TEXT NOT NULL,
      domain    TEXT NOT NULL,
      status    TEXT NOT NULL,
      category  TEXT
    );

    CREATE TABLE IF NOT EXISTS block_sync (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id  INTEGER NOT NULL REFERENCES devices(id),
      timestamp  TEXT NOT NULL,
      domain     TEXT NOT NULL,
      reason     TEXT NOT NULL,
      match_type TEXT NOT NULL,
      category   TEXT
    );

    CREATE TABLE IF NOT EXISTS weekly_summaries (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id   INTEGER NOT NULL REFERENCES devices(id),
      week_start  TEXT NOT NULL,
      total_blocks INTEGER NOT NULL DEFAULT 0,
      total_safe   INTEGER NOT NULL DEFAULT 0,
      total_queries INTEGER NOT NULL DEFAULT 0,
      top_domains  TEXT,
      ai_suggestions TEXT,
      created_at   TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS daily_scores (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id),
      date       TEXT NOT NULL,
      score      INTEGER NOT NULL DEFAULT 50,
      breakdown  TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, date)
    );

    CREATE TABLE IF NOT EXISTS partner_invites (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      from_user   INTEGER NOT NULL REFERENCES users(id),
      to_email    TEXT NOT NULL,
      status      TEXT NOT NULL DEFAULT 'pending',
      created_at  TEXT NOT NULL,
      resolved_at TEXT,
      from_device_id INTEGER REFERENCES devices(id)
    );

    CREATE TABLE IF NOT EXISTS search_queries (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id   INTEGER NOT NULL REFERENCES devices(id),
      timestamp   TEXT NOT NULL,
      query       TEXT NOT NULL,
      engine      TEXT,
      ai_reason   TEXT,
      level       TEXT NOT NULL,
      action_taken TEXT
    );

    CREATE TABLE IF NOT EXISTS email_verification_tokens (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id),
      code       TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used       INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      email      TEXT NOT NULL,
      token      TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used       INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS approval_requests (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id       INTEGER NOT NULL REFERENCES users(id),
      device_id     INTEGER REFERENCES devices(id),
      request_type  TEXT NOT NULL,
      details       TEXT,
      status        TEXT NOT NULL DEFAULT 'pending',
      created_at    TEXT NOT NULL,
      resolved_at   TEXT,
      resolved_by   INTEGER REFERENCES users(id),
      applied       INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS device_access (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      partner_id  INTEGER NOT NULL REFERENCES users(id),
      device_id   INTEGER NOT NULL REFERENCES devices(id),
      granted_at  TEXT NOT NULL,
      UNIQUE(partner_id, device_id)
    );

    CREATE TABLE IF NOT EXISTS whitelist_sync (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id   INTEGER NOT NULL REFERENCES devices(id),
      item        TEXT NOT NULL,
      source      TEXT NOT NULL DEFAULT 'user',
      updated_at  TEXT NOT NULL,
      UNIQUE(device_id, item)
    );

    CREATE TABLE IF NOT EXISTS ai_app_classifications (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id   INTEGER NOT NULL REFERENCES devices(id),
      proc_name   TEXT NOT NULL,
      action      TEXT NOT NULL,
      reason      TEXT,
      updated_at  TEXT NOT NULL,
      UNIQUE(device_id, proc_name)
    );

    CREATE TABLE IF NOT EXISTS dominion_classifications (
      key         TEXT PRIMARY KEY,
      category    TEXT NOT NULL,
      monitor     INTEGER NOT NULL DEFAULT 0,
      source      TEXT NOT NULL DEFAULT 'ai',
      hits        INTEGER NOT NULL DEFAULT 1,
      created_at  TEXT NOT NULL,
      updated_at  TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dominion_status (
      device_id   INTEGER PRIMARY KEY REFERENCES devices(id),
      user_id     INTEGER NOT NULL REFERENCES users(id),
      stats       TEXT,
      updated_at  TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_whitelist_device ON whitelist_sync(device_id);
    CREATE INDEX IF NOT EXISTS idx_ai_app_device ON ai_app_classifications(device_id);
    CREATE INDEX IF NOT EXISTS idx_activity_device_ts ON activity_sync(device_id, timestamp);
    CREATE INDEX IF NOT EXISTS idx_block_device_ts ON block_sync(device_id, timestamp);
    CREATE INDEX IF NOT EXISTS idx_daily_scores_user ON daily_scores(user_id, date);
    CREATE INDEX IF NOT EXISTS idx_search_device_ts ON search_queries(device_id, timestamp);
    CREATE INDEX IF NOT EXISTS idx_partner_invites ON partner_invites(to_email, status);
    CREATE INDEX IF NOT EXISTS idx_approval_user ON approval_requests(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_email_verify ON email_verification_tokens(user_id, used);
    CREATE INDEX IF NOT EXISTS idx_pw_reset ON password_reset_tokens(token, used);

    CREATE TABLE IF NOT EXISTS updates (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      version      TEXT NOT NULL,
      changelog    TEXT,
      package_b64  TEXT NOT NULL,
      package_size INTEGER NOT NULL,
      published_at TEXT NOT NULL,
      published_by INTEGER REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id     INTEGER NOT NULL REFERENCES users(id),
      device_name TEXT NOT NULL DEFAULT 'Unknown Device',
      endpoint    TEXT NOT NULL UNIQUE,
      p256dh      TEXT NOT NULL,
      auth        TEXT NOT NULL,
      created_at  TEXT NOT NULL,
      last_used   TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_push_sub_user ON push_subscriptions(user_id);

    CREATE TABLE IF NOT EXISTS maintenance_windows (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      created_by  INTEGER NOT NULL REFERENCES users(id),
      start_time  TEXT NOT NULL,
      end_time    TEXT NOT NULL,
      reason      TEXT NOT NULL,
      notified_at TEXT,
      created_at  TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS partner_links (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id     INTEGER NOT NULL REFERENCES users(id),
      partner_id  INTEGER NOT NULL REFERENCES users(id),
      created_at  TEXT NOT NULL,
      UNIQUE(user_id, partner_id)
    );
    CREATE INDEX IF NOT EXISTS idx_partner_links_partner ON partner_links(partner_id);
    CREATE INDEX IF NOT EXISTS idx_partner_links_user ON partner_links(user_id);

    CREATE TABLE IF NOT EXISTS diagnostic_bundles (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id    INTEGER NOT NULL REFERENCES devices(id),
      requested_by TEXT NOT NULL,
      request_id   TEXT UNIQUE NOT NULL,
      status       TEXT NOT NULL DEFAULT 'pending',
      bundle_data  TEXT,
      created_at   TEXT NOT NULL,
      approved_at  TEXT,
      uploaded_at  TEXT,
      expires_at   TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_diag_device ON diagnostic_bundles(device_id);
    CREATE INDEX IF NOT EXISTS idx_diag_request ON diagnostic_bundles(request_id);

    -- ── Temperance v2: Passive Daily Logging & High-Reasoning AI Review ─────

    CREATE TABLE IF NOT EXISTS activity_events (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id            INTEGER NOT NULL REFERENCES users(id),
      device_id          INTEGER NOT NULL REFERENCES devices(id),
      timestamp          TEXT NOT NULL,
      event_type         TEXT NOT NULL,
      app_name           TEXT,
      domain             TEXT,
      title              TEXT,
      url                TEXT,
      snippet            TEXT,
      duration_sec       INTEGER NOT NULL DEFAULT 0,
      metadata           TEXT,
      reviewed_report_id INTEGER,
      created_at         TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v2_events_user_ts ON activity_events(user_id, timestamp);
    CREATE INDEX IF NOT EXISTS idx_v2_events_device_ts ON activity_events(device_id, timestamp);
    CREATE INDEX IF NOT EXISTS idx_v2_events_reviewed ON activity_events(reviewed_report_id);

    CREATE TABLE IF NOT EXISTS daily_reports (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id          INTEGER NOT NULL REFERENCES users(id),
      report_date      TEXT NOT NULL,
      status           TEXT NOT NULL DEFAULT 'clean',
      strictness_level TEXT NOT NULL DEFAULT 'moderate',
      summary          TEXT,
      report_json      TEXT NOT NULL,
      model_used       TEXT,
      ai_tier          TEXT NOT NULL DEFAULT 'byok',
      token_usage      TEXT,
      emailed_at       TEXT,
      pushed_at        TEXT,
      created_at       TEXT NOT NULL,
      UNIQUE(user_id, report_date)
    );
    CREATE INDEX IF NOT EXISTS idx_v2_reports_user_date ON daily_reports(user_id, report_date);

    CREATE TABLE IF NOT EXISTS report_item_notes (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id   INTEGER NOT NULL REFERENCES daily_reports(id) ON DELETE CASCADE,
      item_id     TEXT NOT NULL,
      author_id   INTEGER NOT NULL REFERENCES users(id),
      author_role TEXT NOT NULL,
      note_type   TEXT NOT NULL,
      note_text   TEXT NOT NULL,
      created_at  TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v2_notes_report ON report_item_notes(report_id, item_id);

    CREATE TABLE IF NOT EXISTS ai_context_rules (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id          INTEGER NOT NULL REFERENCES users(id),
      rule_type        TEXT NOT NULL,
      title            TEXT NOT NULL,
      instruction      TEXT NOT NULL,
      created_by       INTEGER NOT NULL REFERENCES users(id),
      created_by_role  TEXT NOT NULL,
      source_report_id INTEGER REFERENCES daily_reports(id),
      active           INTEGER NOT NULL DEFAULT 1,
      created_at       TEXT NOT NULL,
      updated_at       TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v2_rules_user ON ai_context_rules(user_id, active);

    CREATE TABLE IF NOT EXISTS ai_user_settings (
      user_id                  INTEGER PRIMARY KEY REFERENCES users(id),
      strictness_level         TEXT NOT NULL DEFAULT 'moderate',
      enabled_categories       TEXT NOT NULL DEFAULT '["adult"]',
      ai_tier                  TEXT NOT NULL DEFAULT 'managed',
      byok_provider            TEXT NOT NULL DEFAULT 'gemini',
      byok_model               TEXT,
      byok_base_url            TEXT,
      byok_api_key             TEXT,
      managed_fallback_enabled INTEGER NOT NULL DEFAULT 0,
      enable_web_grounding     INTEGER NOT NULL DEFAULT 1,
      pii_scrubbing_enabled    INTEGER NOT NULL DEFAULT 1,
      personal_redaction_terms TEXT NOT NULL DEFAULT '[]',
      report_hour              INTEGER NOT NULL DEFAULT 22,
      timezone                 TEXT NOT NULL DEFAULT 'America/New_York',
      updated_at               TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS onboarding_audits (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id        INTEGER NOT NULL REFERENCES users(id),
      device_id      INTEGER NOT NULL REFERENCES devices(id),
      platform       TEXT NOT NULL,
      raw_inventory  TEXT,
      audit_json     TEXT NOT NULL,
      resolved_items TEXT NOT NULL DEFAULT '{}',
      created_at     TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v2_audits_user ON onboarding_audits(user_id, device_id);

    CREATE TABLE IF NOT EXISTS app_exemptions (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id        INTEGER NOT NULL REFERENCES users(id),
      app_identifier TEXT NOT NULL,
      display_name   TEXT NOT NULL,
      platform       TEXT NOT NULL DEFAULT 'all',
      reason         TEXT NOT NULL DEFAULT '',
      created_by     INTEGER NOT NULL REFERENCES users(id),
      created_at     TEXT NOT NULL,
      UNIQUE(user_id, app_identifier, platform)
    );
    CREATE INDEX IF NOT EXISTS idx_v2_exemptions_user ON app_exemptions(user_id);

    CREATE TABLE IF NOT EXISTS rate_limits (
      bucket_key   TEXT PRIMARY KEY,
      window_start INTEGER NOT NULL,
      hit_count    INTEGER NOT NULL DEFAULT 1
    );
  `);

  // Migrations — add columns that may be missing from older databases
  const migrations = [
    "ALTER TABLE whitelist_sync ADD COLUMN source TEXT NOT NULL DEFAULT 'user'",
    "ALTER TABLE users ADD COLUMN notification_prefs TEXT NOT NULL DEFAULT '{}'",
    "ALTER TABLE devices ADD COLUMN sync_requested INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE devices ADD COLUMN shutdown_requested INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE devices ADD COLUMN app_type TEXT NOT NULL DEFAULT 'temperance'",
    "ALTER TABLE updates ADD COLUMN app_type TEXT NOT NULL DEFAULT 'temperance'",
    "ALTER TABLE devices ADD COLUMN diagnostic_requested TEXT",
    "ALTER TABLE devices ADD COLUMN platform TEXT NOT NULL DEFAULT 'unknown'",
    "ALTER TABLE devices ADD COLUMN logging_status TEXT NOT NULL DEFAULT 'active'",
    "ALTER TABLE devices ADD COLUMN logging_stopped_at TEXT",
    "ALTER TABLE devices ADD COLUMN client_version TEXT",
    "ALTER TABLE ai_user_settings ADD COLUMN byok_base_url TEXT",
    "ALTER TABLE ai_user_settings ADD COLUMN enabled_categories TEXT NOT NULL DEFAULT '[\"adult\"]'",
    "ALTER TABLE partner_invites ADD COLUMN direction TEXT NOT NULL DEFAULT 'request_partner'",
    "ALTER TABLE ai_user_settings ADD COLUMN pii_scrubbing_enabled INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE ai_user_settings ADD COLUMN personal_redaction_terms TEXT NOT NULL DEFAULT '[]'",
  ];
  for (const sql of migrations) {
    try { await client.execute(sql); } catch (_) { /* column already exists */ }
  }

  // Migrate existing partner_id relationships into partner_links
  try {
    await client.execute(
      `INSERT OR IGNORE INTO partner_links (user_id, partner_id, created_at)
       SELECT u.id, u.partner_id, COALESCE(
         (SELECT pi.created_at FROM partner_invites pi WHERE pi.from_user = u.id AND pi.status = 'accepted' LIMIT 1),
         datetime('now')
       )
       FROM users u
       WHERE u.partner_id IS NOT NULL
         AND EXISTS (SELECT 1 FROM devices WHERE user_id = u.id)
         AND NOT EXISTS (SELECT 1 FROM partner_links WHERE user_id = u.id AND partner_id = u.partner_id)`
    );
  } catch (_) { /* already migrated or no data */ }
}

/** Helper to get a single row. */
export async function queryOne(sql: string, args: any[] = []): Promise<Row | null> {
  const client = await ensureDb();
  const result = await client.execute({ sql, args });
  return result.rows[0] ?? null;
}

/** Helper to get multiple rows. */
export async function queryAll(sql: string, args: any[] = []): Promise<Row[]> {
  const client = await ensureDb();
  const result = await client.execute({ sql, args });
  return result.rows;
}

/** Helper to execute a write statement. */
export async function execute(sql: string, args: any[] = []) {
  const client = await ensureDb();
  return client.execute({ sql, args });
}
