"""
Temperance v2 — Cross-Platform On-Device In-App Screen Text Extractor (Linux & Windows).

Solves the desktop blind spot where window titles alone aren't enough — e.g.:
  - Steam (window title stays "Steam" even while browsing store pages or games)
  - Discord / Telegram / Slack (chat feeds, embedded previews, channel content)
  - Desktop streaming / media apps (Netflix, Stremio, FreeTube, VLC, mpv)
  - Image & PDF viewers, VMs, and unknown GUI apps

How it works:
  1. Only runs when a content-capable non-browser app is focused (skips browsers
     handled by the extension, code editors/IDEs, password managers, and banking).
  2. Captures the primary display strictly IN MEMORY via `mss` (zero files written
     to disk, zero screenshots ever uploaded).
  3. Extracts visible text offline via `rapidocr-onnxruntime` (pure pip wheel on
     both Linux & Windows — no native Tesseract installer required), falling back
     to `pytesseract` if available.
  4. Immediately discards the image buffer and returns compact deduplicated text
     (~550 chars) for the once-daily high-reasoning AI review.
"""

from __future__ import annotations

import logging
import os
import sys
from typing import Any

logger = logging.getLogger("temperance_v2.ocr")

IS_WINDOWS = sys.platform == "win32"
MAX_OCR_CHARS = 550

# Browsers are already logged with higher fidelity by the passive browser extension
_BROWSER_PROCS = {
    "chrome", "google-chrome", "google-chrome-stable", "chromium", "chromium-browser",
    "brave", "brave-browser", "vivaldi", "vivaldi-bin", "opera", "microsoft-edge", "msedge",
    "firefox", "firefox-esr", "firefox-bin", "librewolf",
    "chrome.exe", "msedge.exe", "brave.exe", "vivaldi.exe", "opera.exe",
    "firefox.exe", "librewolf.exe",
}

# Skip pure dev/system tools and sensitive password/finance apps
_SKIP_PROCS = {
    "code", "code.exe", "cursor", "cursor.exe", "pycharm", "idea", "clion", "goland",
    "webstorm", "neovim", "nvim", "vim", "emacs", "sublime_text",
    "1password", "1password.exe", "bitwarden", "bitwarden.exe",
    "keepassxc", "keepassxc.exe", "keepass", "keepass.exe",
    "gnome-shell", "cinnamon", "plasmashell", "explorer.exe", "dwm.exe",
    "lockscreen", "screensaver", "temperance", "python", "python3", "pythonw.exe",
}

_SENSITIVE_TITLE_HINTS = (
    "1password", "bitwarden", "keepass", "lastpass", "dashlane",
    "sign in", "log in", "password", "bank", "chase", "fidelity", "vanguard",
)

# Apps where seeing *inside* the window is especially valuable
_CONTENT_CAPABLE_HINTS = (
    "steam", "lutris", "heroic", "epic", "itch", "bottles",
    "discord", "telegram", "signal", "slack", "element", "whatsapp", "teams",
    "vlc", "mpv", "totem", "celluloid", "smplayer", "mpc-hc", "kodi",
    "stremio", "freetube", "netflix", "spotify", "plex",
    "xviewer", "eog", "feh", "shotwell", "pix", "gwenview", "photos", "irfanview",
    "xreader", "evince", "okular", "zathura", "acrobat", "foxit", "sumatrapdf",
    "virtualbox", "vmware", "vmplayer", "qemu", "virt-viewer", "virt-manager",
    "tor", "epiphany", "falkon", "midori",
)

_rapid_ocr: Any = None
_rapid_checked = False


def should_ocr_window(app_name: str, window_title: str) -> bool:
    """Return True if this focused desktop window should have in-app text extracted."""
    app_l = (app_name or "").strip().lower()
    title_l = (window_title or "").strip().lower()
    if not app_l:
        return False
    if app_l in _BROWSER_PROCS or app_l in _SKIP_PROCS:
        return False
    if any(h in title_l for h in _SENSITIVE_TITLE_HINTS):
        return False
    return any(h in app_l or h in title_l for h in _CONTENT_CAPABLE_HINTS)


def _get_rapid_ocr() -> Any:
    global _rapid_ocr, _rapid_checked
    if _rapid_checked:
        return _rapid_ocr
    _rapid_checked = True
    try:
        from rapidocr_onnxruntime import RapidOCR
        _rapid_ocr = RapidOCR()
        logger.info("On-device OCR ready (rapidocr-onnxruntime)")
    except Exception as e:
        logger.debug("rapidocr-onnxruntime unavailable (%s); will try pytesseract fallback", e)
        _rapid_ocr = None
    return _rapid_ocr


def _capture_screen_pil() -> Any:
    """Capture the active desktop (all monitors) strictly in memory as a PIL Image."""
    try:
        import io
        import shutil
        import subprocess
        from PIL import Image

        # Wayland compositors (Hyprland / Sway / wlroots): capture directly to stdout via grim (zero temp files)
        if not IS_WINDOWS and (os.environ.get("WAYLAND_DISPLAY") or os.environ.get("XDG_SESSION_TYPE") == "wayland"):
            if shutil.which("grim"):
                res = subprocess.run(["grim", "-t", "jpeg", "-q", "75", "-"], capture_output=True, timeout=3)
                if res.returncode == 0 and res.stdout:
                    img = Image.open(io.BytesIO(res.stdout))
                    img.load()
                    if img.width > 2200:
                        scale = 2200 / img.width
                        img = img.resize((2200, int(img.height * scale)))
                    return img

        import mss

        if not IS_WINDOWS and "DISPLAY" not in os.environ:
            os.environ["DISPLAY"] = ":0"

        with mss.mss() as sct:
            # Monitor 0 is the combined virtual desktop across ALL connected displays
            # (prevents dragging Steam/Discord/media onto a second monitor to evade OCR).
            mon = sct.monitors[0]
            shot = sct.grab(mon)
            img = Image.frombytes("RGB", shot.size, shot.rgb)
            if img.width > 2400:
                scale = 2400 / img.width
                img = img.resize((2400, int(img.height * scale)))
            return img
    except Exception as e:
        logger.debug("Screen capture skipped: %s", e)
        return None


def extract_screen_text() -> str:
    """Capture the focused desktop screen in memory and return compact OCR text.

    Returns empty string if capture/OCR dependencies are unavailable or no text is found.
    Screenshots are never saved to disk and never leave the device.
    """
    img = _capture_screen_pil()
    if img is None:
        return ""

    try:
        # 1. Preferred: rapidocr-onnxruntime (pure pip wheel, fast, Linux + Windows)
        engine = _get_rapid_ocr()
        if engine is not None:
            result, _ = engine(img)
            if result:
                lines = []
                seen = set()
                for item in result:
                    # rapidocr returns [box, text, score]
                    text = str(item[1]).strip() if len(item) >= 2 else ""
                    score = float(item[2]) if len(item) >= 3 else 1.0
                    if score >= 0.55 and len(text) >= 2 and text not in seen:
                        seen.add(text)
                        lines.append(text)
                return " · ".join(lines)[:MAX_OCR_CHARS]
            return ""

        # 2. Fallback: pytesseract (if tesseract binary is installed on the host)
        try:
            import pytesseract
            raw = pytesseract.image_to_string(img)
            lines = []
            seen = set()
            for ln in raw.splitlines():
                t = " ".join(ln.split()).strip()
                if len(t) >= 3 and t not in seen:
                    seen.add(t)
                    lines.append(t)
            return " · ".join(lines)[:MAX_OCR_CHARS]
        except Exception:
            return ""
    except Exception as e:
        logger.debug("In-app OCR extraction failed: %s", e)
        return ""
    finally:
        try:
            img.close()
        except Exception:
            pass
