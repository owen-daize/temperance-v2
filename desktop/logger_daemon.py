"""
Temperance v2 — Unified Cross-Platform Daily Activity Logger Daemon (Linux & Windows).

Replaces ~15,000 lines of real-time active blocking with a lean, rock-solid passive logger:
  1. Active window / application session tracker (coalesced, zero AI calls).
  2. Local HTTP receiver (127.0.0.1:8080) for the passive browser extension
     (`/v2/event`, `/v2/heartbeat`, `/v2/status`).
  3. Unlogged Browser Guard: warns with a 30-second grace period if a browser is
     running without the logging extension heartbeat, closes it if still missing,
     and logs an integrity event for the daily review.
  4. Passive terminal history & package install watcher (for daily circumvention review).
  5. Unclean-kill / tamper detection (immediately alerts partner via `/api/v2/logging-state`).
  6. Periodic batch sync to `POST /api/v2/ingest` (deletes uploaded rows immediately).
"""

from __future__ import annotations

import json
import logging
import os
import re
import signal
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import requests

from desktop import CLIENT_VERSION, screen_ocr, store

IS_WINDOWS = sys.platform == "win32"
_NOWIN = subprocess.CREATE_NO_WINDOW if IS_WINDOWS else 0

LOCAL_HOST = "127.0.0.1"
LOCAL_PORT = 8080
SYNC_INTERVAL_SEC = 300        # 5 minutes
WINDOW_POLL_SEC = 5            # active window check every 5s
IN_APP_OCR_COOLDOWN_SEC = 30   # on-device screen text extraction cooldown for Steam/Discord/media apps
BROWSER_GUARD_POLL_SEC = 10    # unlogged browser check every 10s
EXTENSION_TIMEOUT_SEC = 90     # 3 missed 30s MV3 heartbeats (avoids false kills under Chrome alarm throttling)
UNLOGGED_GRACE_SEC = 30        # 30s warning grace period before closing unlogged browser
STARTUP_GRACE_SEC = 45         # let browser extensions initialize after daemon start

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] temperance-v2: %(message)s",
)
logger = logging.getLogger("temperance_v2")

_shutdown_event = threading.Event()
_daemon_start_ts = time.time()

# Per-browser extension heartbeats: browser_key ("chrome" | "brave" | "edge" | "vivaldi" | "opera" | "chromium" | "firefox") -> last_seen_ts
_hb_lock = threading.Lock()
_extension_heartbeats: dict[str, float] = {}
_browser_warned_at: dict[str, float] = {}

_CHROMIUM_PROCS_LINUX = {
    "chrome", "google-chrome", "google-chrome-stable", "google-chrome-s",
    "chromium", "chromium-browser", "chromium-browse",
    "brave", "brave-browser", "vivaldi", "vivaldi-bin",
    "opera", "microsoft-edge", "microsoft-edge-stable", "msedge",
}
_FIREFOX_PROCS_LINUX = {"firefox", "firefox-esr", "firefox-bin"}
_UNSUPPORTED_BROWSERS_LINUX = {
    "tor", "tor-browser", "firefox.real", "librewolf",
    "epiphany", "epiphany-browser", "epiphany-browse", "falkon", "midori",
    "waterfox", "zen", "zen-bin", "floorp", "mullvadbrowser", "thorium",
    "qutebrowser", "ungoogled-chromium", "palemoon", "seamonkey",
}

_CHROMIUM_PROCS_WIN = {"chrome.exe", "msedge.exe", "brave.exe", "vivaldi.exe", "opera.exe", "chromium.exe"}
_FIREFOX_PROCS_WIN = {"firefox.exe"}
_UNSUPPORTED_BROWSERS_WIN = {
    "tor.exe", "tor-browser", "librewolf.exe", "waterfox.exe", "zen.exe", "arc.exe",
    "floorp.exe", "mullvadbrowser.exe", "thorium.exe", "duckduckgo.exe",
}


def _browser_key_for_proc(proc_name: str) -> str | None:
    """Map an OS browser process name to its specific per-browser heartbeat key (or None if unsupported)."""
    p = proc_name.lower()
    if p in (_UNSUPPORTED_BROWSERS_LINUX | _UNSUPPORTED_BROWSERS_WIN):
        return None
    if p in (_FIREFOX_PROCS_LINUX | _FIREFOX_PROCS_WIN):
        return "firefox"
    if "brave" in p:
        return "brave"
    if "edge" in p or "msedge" in p:
        return "edge"
    if "vivaldi" in p:
        return "vivaldi"
    if "opera" in p:
        return "opera"
    if "chromium" in p:
        return "chromium"
    if "chrome" in p:
        return "chrome"
    return None

# Notable shell commands / tools worth including in the daily circumvention review
_NOTABLE_CMD_RE = re.compile(
    r"\b(sudo|apt|apt-get|dpkg|flatpak|snap|pacman|dnf|winget|choco|scoop|"
    r"systemctl|service|kill|pkill|killall|taskkill|sc\s+stop|net\s+stop|"
    r"vboxmanage|virtualbox|qemu|vmware|docker|podman|wsl|openvpn|wg-quick|"
    r"wireguard|tailscale|mullvad|tor|proxychains|curl|wget|git\s+clone|"
    r"efibootmgr|grub|bcdedit|useradd|adduser|passwd|chmod|iptables|ufw|"
    r"temperance|accountability)\b",
    re.IGNORECASE,
)


# ---------------------------------------------------------------------------
# Webapp API helpers
# ---------------------------------------------------------------------------

def _get_api_creds() -> tuple[str, str]:
    url = store.get_setting("web_api_url", "https://temperance-app.vercel.app").rstrip("/")
    key = store.get_setting("web_api_key", "")
    return url, key


def is_device_linked() -> bool:
    return bool(store.get_setting("web_api_key", ""))


def is_logging_stopped_by_user() -> bool:
    return store.get_setting("logging_stopped_by_user", "0") == "1"


def notify_logging_state(action: str, reason: str = "", *, queue_on_failure: bool = True) -> bool:
    """
    Call POST /api/v2/logging-state (immediate partner alert on stop/tamper).
    If offline or delivery fails, queues the alert locally in SQLite so it is
    guaranteed to retry and deliver as soon as network returns.
    """
    api_url, api_key = _get_api_creds()
    if not api_key:
        return False
    try:
        resp = requests.post(
            f"{api_url}/api/v2/logging-state",
            headers={"x-api-key": api_key, "Content-Type": "application/json"},
            json={"action": action, "reason": reason},
            timeout=15,
        )
        if resp.status_code == 200:
            return True
    except Exception as e:
        logger.warning("Failed to report logging state (%s): %s", action, e)

    if queue_on_failure:
        try:
            store.enqueue_alert(action, reason)
        except Exception:
            pass
    return False


def flush_pending_alerts() -> int:
    """Retry any logging-state partner alerts that failed while offline."""
    pending = store.fetch_pending_alerts(limit=20)
    if not pending:
        return 0
    delivered_ids: list[int] = []
    for item in pending:
        reason = item["reason"]
        if item["timestamp"] and "(delayed from" not in reason:
            reason = f"{reason} (delayed from {item['timestamp'][:19]}Z)".strip()
        if notify_logging_state(item["action"], reason, queue_on_failure=False):
            delivered_ids.append(item["id"])
        else:
            break  # still offline
    if delivered_ids:
        store.delete_alerts(delivered_ids)
    return len(delivered_ids)


def sync_queued_events() -> int:
    """
    Upload buffered offline/pending events to POST /api/v2/ingest and delete
    uploaded rows. Also retries any undelivered offline partner alerts first.
    """
    api_url, api_key = _get_api_creds()
    if not api_key:
        return 0
    try:
        flush_pending_alerts()
    except Exception:
        pass

    plat = "windows" if IS_WINDOWS else "linux"
    total_uploaded = 0

    for batch_num in range(10):
        events = store.fetch_pending_events(limit=250)
        if batch_num > 0 and not events:
            break

        payload_events = [
            {
                "timestamp": e["timestamp"],
                "event_type": e["event_type"],
                "app_name": e["app_name"],
                "domain": e["domain"],
                "title": e["title"],
                "url": e["url"],
                "snippet": e["snippet"],
                "duration_sec": e["duration_sec"],
                "metadata": e["metadata"],
            }
            for e in events
        ]

        try:
            resp = requests.post(
                f"{api_url}/api/v2/ingest",
                headers={"x-api-key": api_key, "Content-Type": "application/json"},
                json={
                    "platform": plat,
                    "client_version": CLIENT_VERSION,
                    "events": payload_events,
                },
                timeout=20,
            )
            if resp.status_code == 200:
                if events:
                    store.delete_events([e["id"] for e in events])
                    total_uploaded += len(events)
                try:
                    data = resp.json()
                    if isinstance(data.get("exempt_apps"), list):
                        store.set_exempt_apps(data["exempt_apps"])
                    if isinstance(data.get("pii_scrubbing_enabled"), bool):
                        store.set_setting(
                            "pii_scrubbing_enabled", "1" if data["pii_scrubbing_enabled"] else "0"
                        )
                    if isinstance(data.get("personal_redaction_terms"), list):
                        store.set_personal_redaction_terms(
                            [str(t) for t in data["personal_redaction_terms"]]
                        )
                except Exception:
                    pass
                store.set_setting("last_sync_at", store.utc_now_iso())
                store.set_setting("last_sync_status", "ok")
                if len(events) < 250:
                    break
            else:
                store.set_setting("last_sync_status", f"HTTP {resp.status_code}")
                break
        except Exception as e:
            store.set_setting("last_sync_status", str(e)[:120])
            logger.debug("Sync failed (events stay buffered offline): %s", e)
            break

    return total_uploaded


def fetch_remote_exemptions() -> tuple[bool, list[dict[str, Any]], str]:
    """Pull current app exemptions from GET /api/v2/exemptions and cache locally."""
    api_url, api_key = _get_api_creds()
    if not api_key:
        return False, store.get_exempt_apps(), "Device not linked yet"
    try:
        resp = requests.get(
            f"{api_url}/api/v2/exemptions",
            headers={"x-api-key": api_key},
            timeout=15,
        )
        if resp.status_code == 200:
            items = resp.json().get("exemptions", [])
            if isinstance(items, list):
                store.set_exempt_apps(items)
                return True, items, ""
        return False, store.get_exempt_apps(), f"HTTP {resp.status_code}"
    except Exception as e:
        return False, store.get_exempt_apps(), str(e)


def add_remote_exemption(
    app_identifier: str,
    display_name: str = "",
    reason: str = "",
) -> dict[str, Any]:
    """Add an app exemption (immediately notifies accountability partner)."""
    api_url, api_key = _get_api_creds()
    if not api_key:
        return {"ok": False, "error": "Link this device to your Temperance account first so your partner can be notified."}
    plat = "windows" if IS_WINDOWS else "linux"
    try:
        resp = requests.post(
            f"{api_url}/api/v2/exemptions",
            headers={"x-api-key": api_key, "Content-Type": "application/json"},
            json={
                "app_identifier": app_identifier.strip(),
                "display_name": (display_name or app_identifier).strip(),
                "platform": plat,
                "reason": reason.strip(),
            },
            timeout=15,
        )
        data = resp.json()
        if resp.status_code == 200 and data.get("ok"):
            fetch_remote_exemptions()
            return data
        return {"ok": False, "error": data.get("error", f"HTTP {resp.status_code}")}
    except Exception as e:
        return {"ok": False, "error": str(e)}


def remove_remote_exemption(exemption_id: int) -> dict[str, Any]:
    """Remove an app exemption (notifies accountability partner)."""
    api_url, api_key = _get_api_creds()
    if not api_key:
        return {"ok": False, "error": "Device not linked"}
    try:
        resp = requests.delete(
            f"{api_url}/api/v2/exemptions?id={int(exemption_id)}",
            headers={"x-api-key": api_key},
            timeout=15,
        )
        data = resp.json()
        if resp.status_code == 200 and data.get("ok"):
            fetch_remote_exemptions()
            return data
        return {"ok": False, "error": data.get("error", f"HTTP {resp.status_code}")}
    except Exception as e:
        return {"ok": False, "error": str(e)}


# ---------------------------------------------------------------------------
# Local HTTP receiver for the passive browser extension
# ---------------------------------------------------------------------------

class _ExtensionHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        return  # quiet local server

    def _allowed_origin(self) -> str | None:
        origin = (self.headers.get("Origin") or "").strip()
        if not origin:
            return None
        if origin.startswith(("chrome-extension://", "moz-extension://", "extension://")):
            return origin
        return None

    def _send_json(self, code: int, body: dict[str, Any]) -> None:
        raw = json.dumps(body).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        allowed = self._allowed_origin()
        if allowed:
            self.send_header("Access-Control-Allow-Origin", allowed)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        # Required by Chrome 130+ Private Network Access / Local Network Access preflights
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self) -> None:
        self._send_json(200, {"ok": True})

    def do_GET(self) -> None:
        clean_path = self.path.split("?", 1)[0]
        if clean_path == "/v2/status":
            now = time.time()
            with _hb_lock:
                browsers_connected = {
                    k: (now - ts) < EXTENSION_TIMEOUT_SEC
                    for k, ts in _extension_heartbeats.items()
                }
                chromium_ok = any(
                    browsers_connected.get(k, False)
                    for k in ("chrome", "brave", "edge", "vivaldi", "opera", "chromium")
                )
                firefox_ok = bool(browsers_connected.get("firefox", False))
            self._send_json(
                200,
                {
                    "ok": True,
                    "version": CLIENT_VERSION,
                    "logging_active": not is_logging_stopped_by_user(),
                    "chromium_connected": chromium_ok,
                    "firefox_connected": firefox_ok,
                    "browsers_connected": browsers_connected,
                },
            )
            return

        if clean_path == "/v2/chrome-update.xml":
            ext_id = store.get_setting("chromium_ext_id", "")
            ext_ver = store.get_setting("chromium_ext_version", "2.1.0")
            if not ext_id:
                meta_path = Path("/usr/local/share/temperance-v2/ext_meta.json")
                if meta_path.exists():
                    try:
                        m = json.loads(meta_path.read_text(encoding="utf-8"))
                        ext_id = str(m.get("ext_id", ""))
                        ext_ver = str(m.get("version", "2.1.0"))
                    except Exception:
                        pass
            if not ext_id:
                self._send_json(404, {"error": "extension not packed yet"})
                return
            xml = (
                "<?xml version='1.0' encoding='UTF-8'?>\n"
                "<gupdate xmlns='http://www.google.com/update2/response' protocol='2.0'>\n"
                f"  <app appid='{ext_id}'>\n"
                f"    <updatecheck codebase='http://127.0.0.1:{LOCAL_PORT}/v2/extension.crx' version='{ext_ver}' />\n"
                "  </app>\n"
                "</gupdate>\n"
            ).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/xml; charset=utf-8")
            self.send_header("Content-Length", str(len(xml)))
            self.end_headers()
            self.wfile.write(xml)
            return

        if clean_path == "/v2/extension.crx":
            crx_candidates = [
                store.get_data_dir() / "temperance-v2.crx",
                Path("/usr/local/share/temperance-v2/temperance-v2.crx"),
            ]
            crx_file = next((p for p in crx_candidates if p.exists()), None)
            if not crx_file:
                self._send_json(404, {"error": "CRX not found"})
                return
            data = crx_file.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "application/x-chrome-extension")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        if clean_path == "/v2/extension.xpi":
            xpi_candidates = [
                store.get_data_dir() / "temperance-v2.xpi",
                Path("/usr/local/share/temperance-v2/temperance-v2.xpi"),
            ]
            xpi_file = next((p for p in xpi_candidates if p.exists()), None)
            if not xpi_file:
                self._send_json(404, {"error": "XPI not found"})
                return
            data = xpi_file.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "application/x-xpinstall")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        self._send_json(404, {"error": "not found"})

    def do_POST(self) -> None:
        # Reject browser web-page origins so malicious websites cannot spoof heartbeats or inject events
        origin = (self.headers.get("Origin") or "").strip()
        if origin and not origin.startswith(("chrome-extension://", "moz-extension://", "extension://")):
            self._send_json(403, {"error": "forbidden origin"})
            return

        length = int(self.headers.get("Content-Length", "0") or 0)
        raw = self.rfile.read(min(length, 65536))
        try:
            data = json.loads(raw.decode("utf-8")) if raw else {}
        except Exception:
            self._send_json(400, {"error": "invalid json"})
            return

        if self.path == "/v2/heartbeat":
            browser = str(data.get("browser", "chromium")).strip().lower()
            valid_keys = {"chrome", "brave", "edge", "vivaldi", "opera", "chromium", "firefox"}
            key = browser if browser in valid_keys else ("firefox" if "firefox" in browser else "chromium")
            with _hb_lock:
                _extension_heartbeats[key] = time.time()
            self._send_json(200, {"ok": True})
            return

        if self.path == "/v2/event":
            if not is_device_linked():
                self._send_json(200, {"ok": True, "unlinked": True})
                return
            if is_logging_stopped_by_user():
                self._send_json(200, {"ok": True, "paused": True})
                return
            ev_type = str(data.get("event_type", "page_visit"))
            if ev_type not in ("page_visit", "search", "integrity_event"):
                ev_type = "page_visit"
            store.enqueue_event(
                ev_type,
                app_name=str(data.get("browser", "browser")),
                domain=data.get("domain"),
                title=data.get("title"),
                url=data.get("url"),
                snippet=data.get("snippet"),
                duration_sec=int(data.get("duration_sec", 0) or 0),
            )
            self._send_json(200, {"ok": True})
            return

        self._send_json(404, {"error": "not found"})


class _ReusableHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def _run_local_receiver() -> None:
    server: _ReusableHTTPServer | None = None
    while not _shutdown_event.is_set() and server is None:
        try:
            server = _ReusableHTTPServer((LOCAL_HOST, LOCAL_PORT), _ExtensionHandler)
            server.timeout = 1.0
        except OSError as e:
            logger.warning(
                "Local receiver bind failed on %s:%d (%s) — retrying in 2s",
                LOCAL_HOST, LOCAL_PORT, e,
            )
            _shutdown_event.wait(2.0)

    if server is None:
        return

    logger.info("Local extension receiver listening on http://%s:%d", LOCAL_HOST, LOCAL_PORT)
    try:
        while not _shutdown_event.is_set():
            server.handle_request()
    finally:
        try:
            server.server_close()
        except Exception:
            pass


# ---------------------------------------------------------------------------
# Active window / app session logger (Linux & Windows)
# ---------------------------------------------------------------------------

def _get_active_window() -> tuple[str, str] | None:
    """Return (app_name, window_title) of the currently focused desktop window."""
    if IS_WINDOWS:
        try:
            import ctypes
            import psutil

            user32 = ctypes.windll.user32
            hwnd = user32.GetForegroundWindow()
            if not hwnd:
                return None
            length = user32.GetWindowTextLengthW(hwnd)
            buf = ctypes.create_unicode_buffer(length + 1)
            user32.GetWindowTextW(hwnd, buf, length + 1)
            title = buf.value.strip()

            pid = ctypes.c_ulong()
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            app = psutil.Process(pid.value).name() if pid.value else "unknown"
            return (app, title)
        except Exception:
            return None

    # Linux: Wayland compositors first (Hyprland, Sway, KDE kdotool), then X11/XWayland xdotool
    if os.environ.get("WAYLAND_DISPLAY") or os.environ.get("XDG_SESSION_TYPE") == "wayland":
        # 1. Hyprland
        try:
            out = subprocess.run(
                ["hyprctl", "activewindow", "-j"],
                capture_output=True, text=True, timeout=2,
            )
            if out.returncode == 0 and out.stdout.strip():
                info = json.loads(out.stdout)
                app = str(info.get("class") or info.get("initialClass") or "").strip()
                title = str(info.get("title") or "").strip()
                if app or title:
                    return (app or "unknown", title)
        except Exception:
            pass

        # 2. Sway / wlroots swaymsg
        try:
            out = subprocess.run(
                ["swaymsg", "-t", "get_tree"],
                capture_output=True, text=True, timeout=2,
            )
            if out.returncode == 0 and out.stdout.strip():
                tree = json.loads(out.stdout)
                stack = [tree]
                while stack:
                    node = stack.pop()
                    if node.get("focused"):
                        app = str(node.get("app_id") or (node.get("window_properties") or {}).get("class") or "unknown")
                        title = str(node.get("name") or "")
                        return (app, title)
                    stack.extend(node.get("nodes") or [])
                    stack.extend(node.get("floating_nodes") or [])
        except Exception:
            pass

        # 3. KDE Plasma Wayland (kdotool)
        try:
            wid = subprocess.run(
                ["kdotool", "getactivewindow"],
                capture_output=True, text=True, timeout=2,
            ).stdout.strip()
            if wid:
                title = subprocess.run(
                    ["kdotool", "getwindowname", wid],
                    capture_output=True, text=True, timeout=2,
                ).stdout.strip()
                app = subprocess.run(
                    ["kdotool", "getwindowclassname", wid],
                    capture_output=True, text=True, timeout=2,
                ).stdout.strip() or "unknown"
                if app or title:
                    return (app, title)
        except Exception:
            pass

    # Linux X11 / XWayland via xdotool
    try:
        env = os.environ.copy()
        env.setdefault("DISPLAY", ":0")
        wid = subprocess.run(
            ["xdotool", "getactivewindow"],
            capture_output=True, text=True, timeout=2, env=env,
        ).stdout.strip()
        if not wid:
            return None
        title = subprocess.run(
            ["xdotool", "getwindowname", wid],
            capture_output=True, text=True, timeout=2, env=env,
        ).stdout.strip()
        pid = subprocess.run(
            ["xdotool", "getwindowpid", wid],
            capture_output=True, text=True, timeout=2, env=env,
        ).stdout.strip()
        app = "unknown"
        if pid.isdigit():
            try:
                app = Path(f"/proc/{pid}/comm").read_text().strip()
            except Exception:
                pass
        return (app, title)
    except Exception:
        return None


def _run_window_logger() -> None:
    current_key: tuple[str, str] | None = None
    session_start = time.time()
    last_ocr_ts = 0.0
    last_ocr_sig = ""

    def _flush(key: tuple[str, str] | None, start_ts: float) -> None:
        if not key:
            return
        dur = int(time.time() - start_ts)
        if dur < 3:
            return
        app_name, title = key
        if not app_name and not title:
            return
        if store.is_app_exempt(app_name, title):
            return
        store.enqueue_event(
            "app_session",
            app_name=app_name,
            title=title,
            duration_sec=dur,
        )

    while not _shutdown_event.is_set():
        try:
            if not is_device_linked() or is_logging_stopped_by_user():
                if current_key is not None:
                    if is_device_linked():
                        _flush(current_key, session_start)
                    current_key = None
                _shutdown_event.wait(WINDOW_POLL_SEC)
                continue

            active = _get_active_window()
            if active != current_key:
                _flush(current_key, session_start)
                current_key = active
                session_start = time.time()
            elif current_key is not None and (time.time() - session_start) >= 300:
                # Flush long sessions every 5 minutes so data stays fresh
                _flush(current_key, session_start)
                session_start = time.time()

            # On-device in-app screen text extraction (Steam, Discord, media/streaming, PDFs, VMs)
            if current_key is not None:
                app_name, title = current_key
                now = time.time()
                if (
                    not store.is_app_exempt(app_name, title)
                    and (now - last_ocr_ts) >= IN_APP_OCR_COOLDOWN_SEC
                    and screen_ocr.should_ocr_window(app_name, title)
                ):
                    last_ocr_ts = now
                    ocr_text = screen_ocr.extract_screen_text()
                    if ocr_text:
                        sig = f"{app_name}|{ocr_text[:100]}"
                        if sig != last_ocr_sig:
                            last_ocr_sig = sig
                            store.enqueue_event(
                                "ocr_snapshot",
                                app_name=app_name,
                                title=title or f"In-app view ({app_name})",
                                snippet=ocr_text,
                            )
        except Exception as e:
            logger.debug("Window logger iteration error: %s", e)

        _shutdown_event.wait(WINDOW_POLL_SEC)

    try:
        _flush(current_key, session_start)
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Unlogged Browser Guard (30s warning grace → close → log integrity event)
# ---------------------------------------------------------------------------

def _list_running_browsers() -> dict[str, list[int]]:
    found: dict[str, list[int]] = {}
    if IS_WINDOWS:
        valid = _CHROMIUM_PROCS_WIN | _FIREFOX_PROCS_WIN | _UNSUPPORTED_BROWSERS_WIN
        try:
            import psutil  # type: ignore

            for p in psutil.process_iter(["pid", "name", "exe"]):
                try:
                    name = (p.info.get("name") or "").lower()
                    if name not in valid:
                        continue
                    exe_path = (p.info.get("exe") or "").lower()
                    # Windows Tor Browser ships as firefox.exe — classify it as tor-browser, NOT Firefox!
                    if name == "firefox.exe" and ("tor browser" in exe_path or "\\tor\\" in exe_path):
                        found.setdefault("tor-browser", []).append(int(p.info["pid"]))
                    else:
                        found.setdefault(name, []).append(int(p.info["pid"]))
                except Exception:
                    continue
            return found
        except Exception:
            pass
        try:
            out = subprocess.run(
                ["tasklist", "/FO", "CSV", "/NH"],
                capture_output=True, text=True, timeout=5, creationflags=_NOWIN,
            ).stdout
            for line in out.splitlines():
                parts = line.strip().split('","')
                if len(parts) < 2:
                    continue
                name = parts[0].strip('"').lower()
                if name in valid:
                    try:
                        found.setdefault(name, []).append(int(parts[1].strip('"')))
                    except ValueError:
                        pass
        except Exception:
            pass
    else:
        valid = _CHROMIUM_PROCS_LINUX | _FIREFOX_PROCS_LINUX | _UNSUPPORTED_BROWSERS_LINUX
        try:
            # Read full command line (`args`) in addition to `comm` so 15-char `comm` truncation
            # (e.g. `chromium-browse`, `google-chrome-s`) and Tor Browser (`firefox.real`) never slip through.
            out = subprocess.run(
                ["ps", "-eo", "pid,comm,args", "--no-headers"],
                capture_output=True, text=True, timeout=5,
            ).stdout
            for line in out.splitlines():
                parts = line.strip().split(None, 2)
                if len(parts) < 2 or not parts[0].isdigit():
                    continue
                pid = int(parts[0])
                comm = parts[1].strip().lower()
                args_str = (parts[2] if len(parts) > 2 else "").lower()
                argv0 = Path(args_str.split()[0]).name if args_str.split() else comm

                if "tor-browser" in args_str or "torbrowser" in args_str or argv0 == "firefox.real":
                    found.setdefault("tor-browser", []).append(pid)
                elif argv0 in valid:
                    found.setdefault(argv0, []).append(pid)
                elif comm in valid:
                    found.setdefault(comm, []).append(pid)
        except Exception:
            pass
    return found


def _show_desktop_warning(title: str, message: str) -> None:
    """Show a non-blocking cross-platform desktop notification."""
    try:
        if IS_WINDOWS:
            ps_script = (
                "Add-Type -AssemblyName PresentationFramework; "
                f"[System.Windows.MessageBox]::Show('{message.replace(chr(39), '')}', "
                f"'{title.replace(chr(39), '')}') | Out-Null"
            )
            subprocess.Popen(
                ["powershell", "-NoProfile", "-WindowStyle", "Hidden", "-Command", ps_script],
                creationflags=_NOWIN,
            )
        else:
            subprocess.Popen(["notify-send", "-u", "critical", title, message])
    except Exception:
        pass


def _close_pids(proc_name: str, pids: list[int]) -> None:
    if IS_WINDOWS:
        subprocess.run(
            ["taskkill", "/F", "/IM", proc_name],
            capture_output=True, timeout=5, creationflags=_NOWIN,
        )
    else:
        for pid in pids:
            try:
                os.kill(pid, signal.SIGTERM)
            except OSError:
                pass
        # Give browser 2s to exit cleanly, then force-kill if a close-confirmation dialog blocked SIGTERM
        time.sleep(2.0)
        for pid in pids:
            try:
                os.kill(pid, 0)  # still alive?
                os.kill(pid, signal.SIGKILL)
            except OSError:
                pass


def _check_unlogged_browsers() -> None:
    if is_logging_stopped_by_user():
        return
    # Do not close browsers before the user has linked this device to an account
    if not store.get_setting("web_api_key", ""):
        _browser_warned_at.clear()
        return
    now = time.time()
    if now - _daemon_start_ts < STARTUP_GRACE_SEC:
        return

    running = _list_running_browsers()
    if not running:
        _browser_warned_at.clear()
        return

    with _hb_lock:
        hb_snapshot = dict(_extension_heartbeats)

    for proc_name, pids in running.items():
        if store.is_app_exempt(proc_name):
            _browser_warned_at.pop(proc_name, None)
            continue
        bkey = _browser_key_for_proc(proc_name)
        if bkey is None:
            # Unsupported / privacy browser (e.g. Tor Browser, LibreWolf, Waterfox, Zen)
            satisfied = False
        else:
            # Match THIS specific browser's heartbeat (prevents leaving Chrome open to shield Brave/Edge!)
            # Also accept legacy generic "chromium" heartbeat for older extension v2.0.0 installs.
            specific_ok = (now - hb_snapshot.get(bkey, 0.0)) < EXTENSION_TIMEOUT_SEC
            legacy_chromium_ok = (
                bkey != "firefox"
                and (now - hb_snapshot.get("chromium", 0.0)) < EXTENSION_TIMEOUT_SEC
                and not any(k in hb_snapshot for k in ("chrome", "brave", "edge", "vivaldi", "opera"))
            )
            satisfied = specific_ok or legacy_chromium_ok

        if satisfied:
            _browser_warned_at.pop(proc_name, None)
            continue

        warned_at = _browser_warned_at.get(proc_name)
        if warned_at is None:
            _browser_warned_at[proc_name] = now
            logger.warning(
                "Unlogged browser '%s' detected — warning user (%ds grace)",
                proc_name, UNLOGGED_GRACE_SEC,
            )
            _show_desktop_warning(
                "Temperance — Unlogged Browser Detected",
                f"{proc_name} is running without the Temperance Logger extension. "
                f"Enable the extension within {UNLOGGED_GRACE_SEC} seconds or it will be closed.",
            )
            store.enqueue_event(
                "integrity_event",
                app_name="browser-guard",
                title=f"Unlogged browser warning: {proc_name}",
                snippet=f"{proc_name} opened without active Temperance logging extension.",
            )
            continue

        if now - warned_at >= UNLOGGED_GRACE_SEC:
            logger.warning("Closing unlogged browser '%s' after grace period", proc_name)
            _close_pids(proc_name, pids)
            _browser_warned_at.pop(proc_name, None)
            store.enqueue_event(
                "integrity_event",
                app_name="browser-guard",
                title=f"Closed unlogged browser: {proc_name}",
                snippet=f"{proc_name} remained without the logging extension after {UNLOGGED_GRACE_SEC}s grace and was closed.",
            )
            notify_logging_state(
                "unlogged_browser",
                f"{proc_name} was opened without the Temperance logging extension and closed after {UNLOGGED_GRACE_SEC}s.",
            )


def _run_browser_guard() -> None:
    while not _shutdown_event.is_set():
        try:
            _check_unlogged_browsers()
        except Exception as e:
            logger.debug("Browser guard error: %s", e)
        _shutdown_event.wait(BROWSER_GUARD_POLL_SEC)


# ---------------------------------------------------------------------------
# Passive shell history & package install watcher
# ---------------------------------------------------------------------------

_file_offsets: dict[str, int] = {}


def _candidate_history_files() -> list[Path]:
    files: list[Path] = []
    if IS_WINDOWS:
        ps_hist = Path(
            os.path.expandvars(
                r"%APPDATA%\Microsoft\Windows\PowerShell\PSReadLine\ConsoleHost_history.txt"
            )
        )
        if ps_hist.exists():
            files.append(ps_hist)
        return files

    homes = [Path("/home")]
    for hroot in homes:
        if hroot.exists():
            for user_dir in hroot.iterdir():
                for fname in (".bash_history", ".zsh_history"):
                    p = user_dir / fname
                    if p.exists():
                        files.append(p)
    for fname in (".bash_history", ".zsh_history"):
        p = Path.home() / fname
        if p.exists() and p not in files:
            files.append(p)
    return files


def _poll_system_logs() -> None:
    linked = is_device_linked()
    if is_logging_stopped_by_user():
        return

    for path in _candidate_history_files():
        key = str(path)
        try:
            size = path.stat().st_size
            if key not in _file_offsets or not linked:
                _file_offsets[key] = size  # start tailing from current EOF once linked
                continue
            if size < _file_offsets[key]:
                _file_offsets[key] = 0
            with open(path, "r", errors="ignore") as f:
                f.seek(_file_offsets[key])
                lines = f.readlines()
                _file_offsets[key] = f.tell()
            for raw in lines:
                cmd = raw.strip()
                if cmd.startswith(": ") and ";" in cmd:
                    cmd = cmd.split(";", 1)[1].strip()
                if cmd and _NOTABLE_CMD_RE.search(cmd):
                    store.enqueue_event(
                        "system_event",
                        app_name="terminal",
                        title="Shell command",
                        snippet=cmd[:300],
                    )
        except Exception:
            continue

    # Linux dpkg install log
    if not IS_WINDOWS:
        dpkg_log = Path("/var/log/dpkg.log")
        if dpkg_log.exists():
            key = str(dpkg_log)
            try:
                size = dpkg_log.stat().st_size
                if key not in _file_offsets or not linked:
                    _file_offsets[key] = size
                else:
                    if size < _file_offsets[key]:
                        _file_offsets[key] = 0
                    with open(dpkg_log, "r", errors="ignore") as f:
                        f.seek(_file_offsets[key])
                        lines = f.readlines()
                        _file_offsets[key] = f.tell()
                    for line in lines:
                        if " install " in line or " remove " in line:
                            store.enqueue_event(
                                "system_event",
                                app_name="dpkg",
                                title="Package change",
                                snippet=line.strip()[:260],
                            )
            except Exception:
                pass


def _run_system_watcher() -> None:
    while not _shutdown_event.is_set():
        try:
            _poll_system_logs()
        except Exception as e:
            logger.debug("System watcher error: %s", e)
        _shutdown_event.wait(15)


# ---------------------------------------------------------------------------
# Periodic batch sync loop
# ---------------------------------------------------------------------------

def _run_sync_loop() -> None:
    while not _shutdown_event.is_set():
        try:
            if not is_logging_stopped_by_user():
                count = sync_queued_events()
                if count:
                    logger.info("Synced %d events to Temperance webapp", count)
            else:
                # Still flush any pending offline stop/tamper alerts even while paused
                flush_pending_alerts()
        except Exception as e:
            logger.debug("Sync loop error: %s", e)
        _shutdown_event.wait(SYNC_INTERVAL_SEC)


# ---------------------------------------------------------------------------
# Lifecycle & Tamper Detection
# ---------------------------------------------------------------------------

_shutdown_signal_received: int | None = None


def _handle_shutdown(signum: int, _frame: Any) -> None:
    """Signal handler must stay non-blocking — actual flush/sync happens on main thread."""
    global _shutdown_signal_received
    _shutdown_signal_received = signum
    _shutdown_event.set()


def main() -> None:
    store.init_db()

    # Detect previous unclean termination (SIGKILL / taskkill /F / unexpected kill)
    if (
        is_device_linked()
        and store.get_setting("daemon_running", "0") == "1"
        and not is_logging_stopped_by_user()
    ):
        logger.warning("Previous daemon run terminated uncleanly — alerting partner")
        store.enqueue_event(
            "integrity_event",
            app_name="temperance-daemon",
            title="Logger daemon terminated uncleanly and auto-restarted",
            snippet="The Temperance v2 background logging service exited without a clean shutdown (possible kill/force-stop or crash) and was automatically restarted.",
        )
        notify_logging_state(
            "tamper_alert",
            "The Temperance v2 logging service was forcibly killed or terminated uncleanly and auto-restarted.",
        )

    store.set_setting("daemon_running", "1")

    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            signal.signal(sig, _handle_shutdown)
        except Exception:
            pass

    threads = [
        threading.Thread(target=_run_local_receiver, daemon=True, name="ext-http"),
        threading.Thread(target=_run_window_logger, daemon=True, name="window-log"),
        threading.Thread(target=_run_browser_guard, daemon=True, name="browser-guard"),
        threading.Thread(target=_run_system_watcher, daemon=True, name="sys-watch"),
        threading.Thread(target=_run_sync_loop, daemon=True, name="web-sync"),
    ]
    for t in threads:
        t.start()

    logger.info("Temperance v2 logger daemon running (v%s)", CLIENT_VERSION)
    _shutdown_event.wait()

    # Clean shutdown sequence on main thread (allows window_logger to flush active session!)
    logger.info("Temperance v2 daemon shutting down (signal %s)", _shutdown_signal_received)
    for t in threads:
        t.join(timeout=3.0)

    try:
        if is_device_linked() and not is_logging_stopped_by_user():
            store.enqueue_event(
                "integrity_event",
                app_name="temperance-daemon",
                title="Logger daemon stopped",
                snippet=f"The Temperance v2 background logging service received signal {_shutdown_signal_received} (system shutdown, service restart, or manual stop).",
            )
            sync_queued_events()
        store.set_setting("daemon_running", "0")
    except Exception:
        pass


if __name__ == "__main__":
    main()
