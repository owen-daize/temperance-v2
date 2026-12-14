"""
Temperance v2 — 1-Click Browser Extension Helper (Linux & Windows).

Detects installed Chromium-family browsers (Chrome, Brave, Edge, Chromium, Vivaldi,
Opera) and Firefox, locates the bundled `extension-chromium` / `extension-firefox`
folders, checks live heartbeat connectivity with the local daemon, and provides
a 1-click workflow to add the passive Temperance Logger extension.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path
from typing import Any

import requests

from desktop import store

IS_WINDOWS = sys.platform == "win32"
_NOWIN = subprocess.CREATE_NO_WINDOW if IS_WINDOWS else 0


def _find_extension_dir(folder_name: str) -> Path | None:
    here = Path(__file__).resolve().parent
    candidates = [
        here.parent / folder_name,
        here / folder_name,
        Path("/opt/temperance-v2") / folder_name,
        Path(os.environ.get("PROGRAMDATA", r"C:\ProgramData")) / "TemperanceV2" / folder_name,
    ]
    for p in candidates:
        if (p / "manifest.json").exists():
            return p
    return None


def get_chromium_ext_dir() -> Path | None:
    return _find_extension_dir("extension-chromium")


def get_firefox_ext_dir() -> Path | None:
    return _find_extension_dir("extension-firefox")


def detect_installed_browsers() -> list[dict[str, str]]:
    """Return installed desktop browsers with their executable path and extension page URL."""
    browsers: list[dict[str, str]] = []
    if IS_WINDOWS:
        pf = os.environ.get("ProgramFiles", r"C:\Program Files")
        pf86 = os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")
        local = os.environ.get("LOCALAPPDATA", "")
        checks = [
            ("Google Chrome", "chromium", "chrome://extensions", [
                rf"{pf}\Google\Chrome\Application\chrome.exe",
                rf"{pf86}\Google\Chrome\Application\chrome.exe",
                rf"{local}\Google\Chrome\Application\chrome.exe",
            ]),
            ("Microsoft Edge", "chromium", "edge://extensions", [
                rf"{pf86}\Microsoft\Edge\Application\msedge.exe",
                rf"{pf}\Microsoft\Edge\Application\msedge.exe",
            ]),
            ("Brave", "chromium", "brave://extensions", [
                rf"{pf}\BraveSoftware\Brave-Browser\Application\brave.exe",
                rf"{local}\BraveSoftware\Brave-Browser\Application\brave.exe",
            ]),
            ("Vivaldi", "chromium", "vivaldi://extensions", [
                rf"{local}\Vivaldi\Application\vivaldi.exe",
                rf"{pf}\Vivaldi\Application\vivaldi.exe",
            ]),
            ("Firefox", "firefox", "about:debugging#/runtime/this-firefox", [
                rf"{pf}\Mozilla Firefox\firefox.exe",
                rf"{pf86}\Mozilla Firefox\firefox.exe",
            ]),
        ]
        for name, family, ext_url, paths in checks:
            for p in paths:
                if p and Path(p).exists():
                    browsers.append({"name": name, "family": family, "exe": p, "ext_url": ext_url})
                    break
    else:
        checks = [
            ("Google Chrome", "chromium", "chrome://extensions", ["google-chrome", "google-chrome-stable"]),
            ("Brave", "chromium", "brave://extensions", ["brave-browser", "brave"]),
            ("Chromium", "chromium", "chrome://extensions", ["chromium", "chromium-browser"]),
            ("Microsoft Edge", "chromium", "edge://extensions", ["microsoft-edge", "microsoft-edge-stable"]),
            ("Vivaldi", "chromium", "vivaldi://extensions", ["vivaldi", "vivaldi-stable"]),
            ("Firefox", "firefox", "about:debugging#/runtime/this-firefox", ["firefox", "firefox-esr"]),
        ]
        for name, family, ext_url, cmds in checks:
            for cmd in cmds:
                exe = shutil.which(cmd)
                if exe:
                    browsers.append({"name": name, "family": family, "exe": exe, "ext_url": ext_url})
                    break
        # Also detect common Flatpak browsers on Linux
        if shutil.which("flatpak"):
            try:
                fp_out = subprocess.run(
                    ["flatpak", "list", "--app", "--columns=application"],
                    capture_output=True, text=True, timeout=3,
                ).stdout
                fp_apps = {line.strip() for line in fp_out.splitlines() if line.strip()}
                fp_checks = [
                    ("Google Chrome", "chromium", "chrome://extensions", "com.google.Chrome"),
                    ("Brave", "chromium", "brave://extensions", "com.brave.Browser"),
                    ("Chromium", "chromium", "chrome://extensions", "org.chromium.Chromium"),
                    ("Microsoft Edge", "chromium", "edge://extensions", "com.microsoft.Edge"),
                    ("Firefox", "firefox", "about:debugging#/runtime/this-firefox", "org.mozilla.firefox"),
                ]
                seen_names = {b["name"] for b in browsers}
                for name, family, ext_url, app_id in fp_checks:
                    if app_id in fp_apps and name not in seen_names:
                        browsers.append({
                            "name": name,
                            "family": family,
                            "exe": f"flatpak:{app_id}",
                            "ext_url": ext_url,
                        })
            except Exception:
                pass
    return browsers


def check_daemon_status() -> dict[str, Any]:
    """Query the local daemon at 127.0.0.1:8080/v2/status (non-blocking short timeout)."""
    try:
        r = requests.get("http://127.0.0.1:8080/v2/status", timeout=1.2)
        if r.status_code == 200:
            data = r.json()
            return {"running": True, **data}
    except Exception:
        pass
    return {"running": False}


def _build_firefox_xpi(ext_dir: Path) -> Path:
    out_path = store.get_data_dir() / "temperance-logger-firefox.xpi"
    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for file_path in ext_dir.rglob("*"):
            if file_path.is_file():
                zf.write(file_path, file_path.relative_to(ext_dir))
    return out_path


def open_extension_folder(family: str = "chromium") -> tuple[bool, str]:
    ext_dir = get_firefox_ext_dir() if family == "firefox" else get_chromium_ext_dir()
    if not ext_dir:
        return False, f"Could not locate extension-{family} folder."
    try:
        if IS_WINDOWS:
            subprocess.Popen(["explorer", str(ext_dir)], creationflags=_NOWIN)
        else:
            subprocess.Popen(["xdg-open", str(ext_dir)])
        return True, str(ext_dir)
    except Exception as e:
        return False, str(e)


def install_extension_for_browser(browser: dict[str, str]) -> dict[str, Any]:
    """
    1-click browser extension setup:
      - Chromium family: launches browser with `--load-extension=<dir>` AND opens
        its Extensions page (`chrome://extensions`, etc.) so if a fresh window opens
        it loads automatically, or if already open the user can click 'Load unpacked'
        and paste the copied path directly.
      - Firefox: packages the extension into a `.xpi` and opens Firefox to
        `about:debugging#/runtime/this-firefox` (or installs the `.xpi` directly).
    """
    family = browser.get("family", "chromium")
    exe = browser.get("exe", "")
    name = browser.get("name", "Browser")
    ext_url = browser.get("ext_url", "chrome://extensions")

    cmd_prefix = ["flatpak", "run", exe.split(":", 1)[1]] if exe.startswith("flatpak:") else [exe]

    if family == "firefox":
        ext_dir = get_firefox_ext_dir()
        if not ext_dir:
            return {"ok": False, "error": "Bundled extension-firefox folder not found."}
        xpi = _build_firefox_xpi(ext_dir)
        try:
            subprocess.Popen(
                [*cmd_prefix, ext_url],
                creationflags=_NOWIN,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return {
                "ok": True,
                "path": str(ext_dir / "manifest.json"),
                "xpi": str(xpi),
                "message": (
                    f"Opened {name} Add-on loader & copied manifest path to clipboard. "
                    f"Click 'Load Temporary Add-on' (or drag {xpi.name}) to finish."
                ),
            }
        except Exception as e:
            return {"ok": False, "error": str(e)}

    # Chromium family
    ext_dir = get_chromium_ext_dir()
    if not ext_dir:
        return {"ok": False, "error": "Bundled extension-chromium folder not found."}

    try:
        subprocess.Popen(
            [*cmd_prefix, f"--load-extension={ext_dir}", ext_url],
            creationflags=_NOWIN,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return {
            "ok": True,
            "path": str(ext_dir),
            "message": (
                f"Launched {name} with Temperance Logger & copied extension path. "
                f"If {name} was already open, enable Developer Mode → 'Load unpacked' → paste path."
            ),
        }
    except Exception as e:
        return {"ok": False, "error": str(e)}
