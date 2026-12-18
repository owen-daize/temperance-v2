"""
Temperance v2 — Minimal local SQLite buffer, settings, & offline alert store.

Holds queued activity events until synced to the Temperance webapp
(`/api/v2/ingest`), then deletes synced rows immediately so the device
never accumulates a long-term surveillance database.

Uses WAL mode + busy_timeout + explicit connection closing so multi-threaded
daemon writes and UI reads never hit `database is locked` or leak FDs.
"""

from __future__ import annotations

import contextlib
import json
import os
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from desktop import pii_scrubber

IS_WINDOWS = sys.platform == "win32"
CURRENT_PLATFORM = "windows" if IS_WINDOWS else "linux"


def get_data_dir() -> Path:
    env_dir = os.environ.get("TEMPERANCE_V2_DATA_DIR")
    if env_dir:
        p = Path(env_dir)
    elif IS_WINDOWS:
        # Unified with install_windows.bat (%ProgramData%\TemperanceV2\data) so
        # Desktop, Start Menu, Task Scheduler, and HKCU\Run always share one DB.
        base = os.environ.get("PROGRAMDATA", r"C:\ProgramData")
        preferred = Path(base) / "TemperanceV2" / "data"
        try:
            preferred.mkdir(parents=True, exist_ok=True)
            # Verify writable by current user; fall back to LOCALAPPDATA if locked down
            probe = preferred / ".write_probe"
            probe.write_text("ok", encoding="utf-8")
            probe.unlink(missing_ok=True)
            p = preferred
        except Exception:
            local = os.environ.get("LOCALAPPDATA", str(Path.home()))
            p = Path(local) / "TemperanceV2" / "data"
    elif os.geteuid() == 0:
        p = Path("/var/lib/accountability/v2")
    else:
        p = Path.home() / ".local" / "share" / "temperance-v2"
    p.mkdir(parents=True, exist_ok=True)
    return p


def get_db_path() -> Path:
    return get_data_dir() / "temperance_v2.db"


@contextlib.contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(str(get_db_path()), timeout=30)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA busy_timeout=15000")
        yield conn
        conn.commit()
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        raise
    finally:
        conn.close()


def init_db() -> None:
    with get_conn() as conn:
        try:
            conn.execute("PRAGMA journal_mode=WAL")
        except Exception:
            pass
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

            CREATE TABLE IF NOT EXISTS pending_alerts (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp  TEXT NOT NULL,
                action     TEXT NOT NULL,
                reason     TEXT NOT NULL DEFAULT ''
            );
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


def enqueue_alert(action: str, reason: str = "") -> None:
    """Persist an undelivered logging-state alert so it retries once online."""
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO pending_alerts (timestamp, action, reason) VALUES (?, ?, ?)",
            (utc_now_iso(), action[:64], reason[:400]),
        )


def fetch_pending_alerts(limit: int = 20) -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT id, timestamp, action, reason FROM pending_alerts ORDER BY id ASC LIMIT ?",
            (limit,),
        ).fetchall()
    return [
        {
            "id": r["id"],
            "timestamp": r["timestamp"],
            "action": r["action"],
            "reason": r["reason"],
        }
        for r in rows
    ]


def delete_alerts(ids: list[int]) -> None:
    if not ids:
        return
    placeholders = ",".join("?" for _ in ids)
    with get_conn() as conn:
        conn.execute(f"DELETE FROM pending_alerts WHERE id IN ({placeholders})", ids)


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
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT key, value FROM settings WHERE key IN ('pii_scrubbing_enabled', 'personal_redaction_terms_json')"
        ).fetchall()
        smap = {r["key"]: r["value"] for r in rows}
        scrub_on = smap.get("pii_scrubbing_enabled", "1") != "0"
        try:
            parsed_terms = json.loads(smap.get("personal_redaction_terms_json", "[]"))
            p_terms = [str(x) for x in parsed_terms] if isinstance(parsed_terms, list) else []
        except Exception:
            p_terms = []

        clean_title = pii_scrubber.scrub_text(title, p_terms, scrub_on) if title else None
        clean_url = pii_scrubber.scrub_url(url, p_terms, scrub_on) if url else None
        clean_snippet = (
            None
            if pii_scrubber.is_sensitive_snippet_domain(domain)
            else (pii_scrubber.scrub_text(snippet, p_terms, scrub_on) if snippet else None)
        )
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
    """
    Strict process-name matching filtered by platform ('all' or current OS).
    Never performs arbitrary substring matching on window titles so exempting
    a short app name like 'Mail' or 'Code' cannot accidentally exempt browsers
    or media apps whose titles contain that word.
    """
    norm_proc = _norm_app(app_name or "")
    if not norm_proc:
        return False
    for item in get_exempt_apps():
        plat = str(item.get("platform", "all") or "all").strip().lower()
        if plat not in ("all", CURRENT_PLATFORM):
            continue
        ident = _norm_app(str(item.get("app_identifier", "")))
        disp = _norm_app(str(item.get("display_name", "")))
        if not ident and not disp:
            continue
        if norm_proc == ident or norm_proc == disp:
            return True
    return False
