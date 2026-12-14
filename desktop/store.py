"""
Temperance v2 — Minimal local SQLite buffer & settings store.

Holds queued activity events until synced to the Temperance webapp
(`/api/v2/ingest`), then deletes synced rows immediately so the device
never accumulates a long-term surveillance database.
"""

from __future__ import annotations

import json
import os
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from desktop import pii_scrubber

IS_WINDOWS = sys.platform == "win32"


def get_data_dir() -> Path:
    env_dir = os.environ.get("TEMPERANCE_V2_DATA_DIR")
    if env_dir:
        p = Path(env_dir)
    elif IS_WINDOWS:
        base = os.environ.get("PROGRAMDATA", r"C:\ProgramData")
        p = Path(base) / "Temperance" / "v2"
    elif os.geteuid() == 0:
        p = Path("/var/lib/accountability/v2")
    else:
        p = Path.home() / ".local" / "share" / "temperance-v2"
    p.mkdir(parents=True, exist_ok=True)
    return p


def get_db_path() -> Path:
    return get_data_dir() / "temperance_v2.db"


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(str(get_db_path()), timeout=10)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA journal_mode=DELETE")
    except Exception:
        pass
    return conn


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS settings (
                key   TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS event_queue (
                id           INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp    TEXT NOT NULL,
                event_type   TEXT NOT NULL,
                app_name     TEXT,
                domain       TEXT,
                title        TEXT,
                url          TEXT,
                snippet      TEXT,
                duration_sec INTEGER NOT NULL DEFAULT 0,
                metadata     TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_queue_ts ON event_queue(timestamp);
            """
        )


def get_setting(key: str, default: str = "") -> str:
    with get_conn() as conn:
        row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
        return row["value"] if row else default


def set_setting(key: str, value: str) -> None:
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO settings (key, value) VALUES (?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, str(value)),
        )


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def enqueue_event(
    event_type: str,
    *,
    app_name: str | None = None,
    domain: str | None = None,
    title: str | None = None,
    url: str | None = None,
    snippet: str | None = None,
    duration_sec: int = 0,
    metadata: dict[str, Any] | None = None,
    timestamp: str | None = None,
) -> None:
    ts = timestamp or utc_now_iso()
    meta_str = json.dumps(metadata) if metadata else None
    scrub_on = get_setting("pii_scrubbing_enabled", "1") != "0"
    p_terms = get_personal_redaction_terms()
    clean_title = pii_scrubber.scrub_text(title, p_terms, scrub_on) if title else None
    clean_url = pii_scrubber.scrub_url(url, p_terms, scrub_on) if url else None
    clean_snippet = (
        None
        if pii_scrubber.is_sensitive_snippet_domain(domain)
        else (pii_scrubber.scrub_text(snippet, p_terms, scrub_on) if snippet else None)
    )
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO event_queue (
                timestamp, event_type, app_name, domain, title, url, snippet, duration_sec, metadata
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                ts,
                event_type,
                (app_name or "")[:120] or None,
                (domain or "")[:200] or None,
                (clean_title or "")[:300] or None,
                (clean_url or "")[:600] or None,
                (clean_snippet or "")[:800] or None,
                max(0, int(duration_sec or 0)),
                meta_str,
            ),
        )


def fetch_pending_events(limit: int = 250) -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM event_queue ORDER BY id ASC LIMIT ?", (limit,)
        ).fetchall()
    out = []
    for r in rows:
        meta = None
        if r["metadata"]:
            try:
                meta = json.loads(r["metadata"])
            except Exception:
                meta = None
        out.append(
            {
                "id": r["id"],
                "timestamp": r["timestamp"],
                "event_type": r["event_type"],
                "app_name": r["app_name"],
                "domain": r["domain"],
                "title": r["title"],
                "url": r["url"],
                "snippet": r["snippet"],
                "duration_sec": r["duration_sec"],
                "metadata": meta,
            }
        )
    return out


def delete_events(ids: list[int]) -> None:
    if not ids:
        return
    placeholders = ",".join("?" for _ in ids)
    with get_conn() as conn:
        conn.execute(f"DELETE FROM event_queue WHERE id IN ({placeholders})", ids)


def pending_count() -> int:
    with get_conn() as conn:
        row = conn.execute("SELECT COUNT(*) AS c FROM event_queue").fetchone()
        return int(row["c"]) if row else 0


def get_personal_redaction_terms() -> list[str]:
    raw = get_setting("personal_redaction_terms_json", "[]")
    try:
        parsed = json.loads(raw)
        return [str(x) for x in parsed] if isinstance(parsed, list) else []
    except Exception:
        return []


def set_personal_redaction_terms(terms: list[str]) -> None:
    set_setting("personal_redaction_terms_json", json.dumps(terms))


def get_exempt_apps() -> list[dict[str, Any]]:
    raw = get_setting("exempt_apps_json", "[]")
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def set_exempt_apps(items: list[dict[str, Any]]) -> None:
    set_setting("exempt_apps_json", json.dumps(items))


def _norm_app(name: str) -> str:
    n = (name or "").strip().lower()
    if n.endswith(".exe"):
        n = n[:-4]
    return n


def is_app_exempt(app_name: str | None, title: str | None = None) -> bool:
    norm_proc = _norm_app(app_name or "")
    norm_title = (title or "").strip().lower()
    if not norm_proc and not norm_title:
        return False
    for item in get_exempt_apps():
        ident = _norm_app(str(item.get("app_identifier", "")))
        disp = _norm_app(str(item.get("display_name", "")))
        if not ident and not disp:
            continue
        if norm_proc and (norm_proc == ident or norm_proc == disp):
            return True
        if ident and len(ident) >= 3 and norm_proc and ident in norm_proc:
            return True
        if disp and len(disp) >= 4 and norm_title and disp in norm_title:
            return True
    return False
