"""
Temperance v2 — True 1-Click Browser Extension Installer (Linux & Windows).

Installs the passive Temperance Logger extension directly into Chromium-family
browsers (Chrome, Brave, Edge, Chromium, Vivaldi, Opera) and Firefox using
native OS policies + signed local CRX3 / XPI packages — no manual Developer
Mode or 'Load unpacked' clicking required!
"""

from __future__ import annotations

import json
import os
import shlex
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import zipfile
from pathlib import Path
from typing import Any

import requests

from desktop import pack_crx3, store

IS_WINDOWS = sys.platform == "win32"
_NOWIN = subprocess.CREATE_NO_WINDOW if IS_WINDOWS else 0

_FIREFOX_EXT_ID = "smartwatch@temperance.local"
_FIREFOX_APP_GUID = "{ec8030f7-c20a-464f-9b0e-13a3a9e97384}"

# Linux Chromium browser policy + external-extension paths
_LINUX_CHROMIUM_TARGETS: dict[str, tuple[str, str]] = {
    "Google Chrome": ("/etc/opt/chrome/policies/managed", "/usr/share/google-chrome/extensions"),
    "Brave": ("/etc/brave/policies/managed", "/usr/share/brave-browser/extensions"),
    "Chromium": ("/etc/chromium/policies/managed", "/usr/share/chromium/extensions"),
    "Microsoft Edge": ("/etc/opt/edge/policies/managed", "/usr/share/microsoft-edge/extensions"),
    "Vivaldi": ("/etc/opt/vivaldi/policies/managed", "/usr/share/vivaldi/extensions"),
    "Opera": ("/etc/opera/policies/managed", "/usr/share/opera/extensions"),
}

_WINDOWS_REG_PATHS: dict[str, str] = {
    "Google Chrome": r"HKLM:\SOFTWARE\Policies\Google\Chrome",
    "Brave": r"HKLM:\SOFTWARE\Policies\BraveSoftware\Brave",
    "Microsoft Edge": r"HKLM:\SOFTWARE\Policies\Microsoft\Edge",
    "Vivaldi": r"HKLM:\SOFTWARE\Policies\Vivaldi",
}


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
                rf"{local}\Mozilla Firefox\firefox.exe",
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
    for b in browsers:
        b["installed"] = is_extension_installed_for_browser(b)
    return browsers


def _browser_key_for_name(name: str, family: str) -> str:
    n = name.lower()
    if family == "firefox" or "firefox" in n:
        return "firefox"
    if "brave" in n:
        return "brave"
    if "edge" in n:
        return "edge"
    if "vivaldi" in n:
        return "vivaldi"
    if "opera" in n:
        return "opera"
    if "chromium" in n:
        return "chromium"
    return "chrome"


def is_extension_installed_for_browser(browser: dict[str, Any]) -> bool:
    """Return True if the Temperance extension is live (heartbeating) or policy-installed for this browser."""
    family = str(browser.get("family", "chromium"))
    name = str(browser.get("name", ""))
    exe = str(browser.get("exe", ""))

    # 1. Live heartbeat from this specific browser is ground truth (also covers unpacked/manual installs!)
    try:
        st = check_daemon_status()
        connected = st.get("browsers_connected")
        if isinstance(connected, dict):
            key = _browser_key_for_name(name, family)
            if connected.get(key):
                return True
    except Exception:
        pass

    # Flatpak browsers cannot read host /etc policy files
    if exe.startswith("flatpak:"):
        return False

    if family == "firefox":
        if IS_WINDOWS:
            for base in (
                os.environ.get("ProgramFiles", r"C:\Program Files"),
                os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"),
                os.environ.get("LOCALAPPDATA", ""),
            ):
                if not base:
                    continue
                p = Path(base) / "Mozilla Firefox" / "distribution" / "policies.json"
                if p.exists():
                    try:
                        if _FIREFOX_EXT_ID in p.read_text(encoding="utf-8", errors="ignore"):
                            return True
                    except Exception:
                        pass
            return False
        policy_path = Path("/etc/firefox/policies/policies.json")
        if policy_path.exists():
            try:
                if _FIREFOX_EXT_ID in policy_path.read_text(encoding="utf-8", errors="ignore"):
                    return True
            except Exception:
                pass
        share_xpi = Path(f"/usr/share/mozilla/extensions/{_FIREFOX_APP_GUID}/{_FIREFOX_EXT_ID}.xpi")
        return share_xpi.exists()

    if IS_WINDOWS:
        try:
            import winreg  # type: ignore
            reg_map = {
                "Google Chrome": r"SOFTWARE\Policies\Google\Chrome\ExtensionInstallForcelist",
                "Brave": r"SOFTWARE\Policies\BraveSoftware\Brave\ExtensionInstallForcelist",
                "Microsoft Edge": r"SOFTWARE\Policies\Microsoft\Edge\ExtensionInstallForcelist",
                "Vivaldi": r"SOFTWARE\Policies\Vivaldi\ExtensionInstallForcelist",
            }
            sub = reg_map.get(name)
            if not sub:
                return False
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, sub) as k:
                i = 0
                while True:
                    try:
                        _, val, _ = winreg.EnumValue(k, i)
                        if "chrome-update.xml" in str(val):
                            return True
                        i += 1
                    except OSError:
                        break
        except Exception:
            return False
        return False

    policy_dir, ext_drop_dir = _LINUX_CHROMIUM_TARGETS.get(name, ("", ""))
    candidate_policy_dirs = [policy_dir] if policy_dir else []
    if name == "Chromium" and "/snap/" in exe:
        candidate_policy_dirs.insert(0, "/var/snap/chromium/current/policies/managed")

    cur_ext_id = store.get_setting("chromium_ext_id", "")
    for pdir in candidate_policy_dirs:
        pf = Path(pdir) / "temperance-v2.json"
        if pf.exists():
            try:
                txt = pf.read_text(encoding="utf-8", errors="ignore")
                if "chrome-update.xml" in txt and (not cur_ext_id or cur_ext_id in txt):
                    return True
            except Exception:
                pass
    if ext_drop_dir and cur_ext_id and (Path(ext_drop_dir) / f"{cur_ext_id}.json").exists():
        return True
    return False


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


def _ensure_local_extension_server() -> None:
    """
    Ensure the persistent background daemon is running and serving
    /v2/chrome-update.xml, /v2/extension.crx, and /v2/extension.xpi on 127.0.0.1:8080.
    Never hijacks port 8080 inside app_ui.py permanently!
    """
    if check_daemon_status().get("running"):
        return
    try:
        from desktop import service_manager
        service_manager.ensure_daemon_service_running()
        for _ in range(12):
            if check_daemon_status().get("running"):
                return
            time.sleep(0.25)
    except Exception:
        pass


def _build_firefox_xpi(ext_dir: Path) -> Path:
    out_path = store.get_data_dir() / "temperance-v2.xpi"
    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for file_path in ext_dir.rglob("*"):
            if file_path.is_file() and not file_path.name.startswith("."):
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


def _run_elevated_linux(script_body: str) -> tuple[bool, str]:
    """Execute a small root setup script via pkexec (or directly if already root)."""
    with tempfile.NamedTemporaryFile("w", suffix=".sh", delete=False, encoding="utf-8") as tf:
        tf.write("#!/bin/bash\nset -e\n" + script_body + "\n")
        script_path = tf.name
    try:
        os.chmod(script_path, 0o755)
        if os.geteuid() == 0:
            cmd = ["bash", script_path]
        elif shutil.which("pkexec"):
            cmd = ["pkexec", "bash", script_path]
        else:
            return False, "pkexec not found — run Temperance with sudo to install system browser policies."
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
        if res.returncode != 0:
            err = (res.stderr or res.stdout or "").strip()
            return False, err or f"Cancelled or failed (exit {res.returncode})"
        return True, (res.stdout or "").strip()
    except Exception as e:
        return False, str(e)
    finally:
        if os.path.exists(script_path):
            try:
                os.unlink(script_path)
            except Exception:
                pass


def _install_chromium_linux(browser: dict[str, str], ext_dir: Path) -> dict[str, Any]:
    name = browser.get("name", "Browser")
    exe = str(browser.get("exe", ""))
    if exe.startswith("flatpak:"):
        return {
            "ok": False,
            "error": (
                f"{name} is installed as a sandboxed Flatpak, which cannot read host /etc policies. "
                f"Install the native .deb/.rpm package of {name}, or load {ext_dir} manually via chrome://extensions."
            ),
            "path": str(ext_dir),
        }

    data_dir = store.get_data_dir()
    pem_path = data_dir / "temperance-ext.pem"
    local_crx = data_dir / "temperance-v2.crx"

    ext_id, version = pack_crx3.pack_crx3(ext_dir, pem_path, local_crx)
    store.set_setting("chromium_ext_id", ext_id)
    store.set_setting("chromium_ext_version", version)

    # Ensure persistent daemon is serving 127.0.0.1:8080/v2/chrome-update.xml & extension.crx
    _ensure_local_extension_server()

    shared_dir = "/usr/local/share/temperance-v2"
    shared_crx = f"{shared_dir}/temperance-v2.crx"
    meta_json = json.dumps({"ext_id": ext_id, "version": version})
    ext_json = json.dumps({"external_crx": shared_crx, "external_version": version}, indent=2)

    # Real Chromium anti-bypass policies: force-install extension AND disable Incognito/Guest/Tor
    # (force-installed extensions never run in Guest Mode or Brave Tor, and Incognito is opt-in by default).
    policy_obj: dict[str, Any] = {
        "IncognitoModeAvailability": 1,
        "BrowserGuestModeEnabled": False,
        "BrowserAddPersonEnabled": False,
        "ExtensionSettings": {
            ext_id: {
                "installation_mode": "force_installed",
                "update_url": "http://127.0.0.1:8080/v2/chrome-update.xml",
                "override_update_url": True,
            }
        },
    }
    if "brave" in name.lower():
        policy_obj["TorDisabled"] = True

    policy_json = json.dumps(policy_obj, indent=2)

    policy_dir, ext_drop_dir = _LINUX_CHROMIUM_TARGETS.get(
        name,
        ("/etc/opt/chrome/policies/managed", "/usr/share/google-chrome/extensions"),
    )
    if name == "Chromium" and "/snap/" in exe:
        policy_dir = "/var/snap/chromium/current/policies/managed"

    lines = [
        f"mkdir -p {shlex.quote(shared_dir)} {shlex.quote(policy_dir)} {shlex.quote(ext_drop_dir)}",
        f"cp {shlex.quote(str(local_crx))} {shlex.quote(shared_crx)}",
        f"chmod 644 {shlex.quote(shared_crx)}",
        f"cat > {shlex.quote(shared_dir + '/ext_meta.json')} << 'EOFMETA'\n{meta_json}\nEOFMETA",
        f"chmod 644 {shlex.quote(shared_dir + '/ext_meta.json')}",
        f"cat > {shlex.quote(ext_drop_dir + '/' + ext_id + '.json')} << 'EOFEXT'\n{ext_json}\nEOFEXT",
        f"chmod 644 {shlex.quote(ext_drop_dir + '/' + ext_id + '.json')}",
        f"cat > {shlex.quote(policy_dir + '/temperance-v2.json')} << 'EOFPOL'\n{policy_json}\nEOFPOL",
        f"chmod 644 {shlex.quote(policy_dir + '/temperance-v2.json')}",
    ]

    ok, err = _run_elevated_linux("\n".join(lines))
    if not ok:
        return {"ok": False, "error": f"Policy install failed: {err}", "path": str(ext_dir)}

    return {
        "ok": True,
        "auto_installed": True,
        "ext_id": ext_id,
        "path": str(ext_dir),
        "message": (
            f"Installed Temperance Logger policy into {name} (ID: {ext_id[:10]}…) and disabled "
            f"Incognito/Guest bypasses. Restart {name} (or reload chrome://policy) to activate."
        ),
    }


def _run_elevated_windows_ps1(script_body: str, timeout: int = 60) -> tuple[bool, str]:
    """Write a temporary UTF-8 .ps1 script and execute it elevated via UAC (avoids nested quoting bugs)."""
    fd, ps1_path = tempfile.mkstemp(prefix="temperance_v2_", suffix=".ps1")
    try:
        with os.fdopen(fd, "w", encoding="utf-8-sig") as f:
            f.write(script_body)
        escaped = ps1_path.replace("'", "''")
        res = subprocess.run(
            [
                "powershell", "-NoProfile", "-Command",
                f"$p = Start-Process powershell -Verb RunAs -Wait -PassThru "
                f"-ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File','{escaped}'); "
                f"exit $p.ExitCode",
            ],
            capture_output=True, text=True, timeout=timeout, creationflags=_NOWIN,
        )
        if res.returncode != 0:
            err = (res.stderr or res.stdout or "").strip()
            return False, err or f"Elevation cancelled or failed (exit {res.returncode})"
        return True, (res.stdout or "").strip()
    except Exception as e:
        return False, str(e)
    finally:
        if os.path.exists(ps1_path):
            try:
                os.unlink(ps1_path)
            except Exception:
                pass


def _install_chromium_windows(browser: dict[str, str], ext_dir: Path) -> dict[str, Any]:
    name = browser.get("name", "Browser")
    data_dir = store.get_data_dir()
    pem_path = data_dir / "temperance-ext.pem"
    local_crx = data_dir / "temperance-v2.crx"

    ext_id, version = pack_crx3.pack_crx3(ext_dir, pem_path, local_crx)
    store.set_setting("chromium_ext_id", ext_id)
    store.set_setting("chromium_ext_version", version)
    _ensure_local_extension_server()

    reg_base = _WINDOWS_REG_PATHS.get(name, r"HKLM:\SOFTWARE\Policies\Google\Chrome")
    forcelist_val = f"{ext_id};http://127.0.0.1:8080/v2/chrome-update.xml"
    ext_entry_json = json.dumps(
        {
            "installation_mode": "force_installed",
            "update_url": "http://127.0.0.1:8080/v2/chrome-update.xml",
        }
    )
    tor_line = (
        f"Set-ItemProperty -Path '{reg_base}' -Name 'TorDisabled' -Type DWord -Value 1\n"
        if "brave" in name.lower()
        else ""
    )

    # Merge into ExtensionInstallForcelist & ExtensionSettings without clobbering existing entries,
    # and enforce IncognitoModeAvailability=1 / BrowserGuestModeEnabled=0 / BrowserAddPersonEnabled=0.
    ps1 = (
        "$ErrorActionPreference = 'Stop'\n"
        f"$base = '{reg_base}'\n"
        f"$flPath = '{reg_base}\\ExtensionInstallForcelist'\n"
        "New-Item -Path $base -Force | Out-Null\n"
        "New-Item -Path $flPath -Force | Out-Null\n"
        "$props = (Get-ItemProperty -Path $flPath -ErrorAction SilentlyContinue).PSObject.Properties | "
        "Where-Object { $_.Name -match '^\\d+$' }\n"
        "$existingSlot = $null\n"
        "$maxSlot = 0\n"
        "foreach ($p in $props) {\n"
        "  $n = [int]$p.Name\n"
        "  if ($n -gt $maxSlot) { $maxSlot = $n }\n"
        "  if ([string]$p.Value -like '*chrome-update.xml*') { $existingSlot = $p.Name }\n"
        "}\n"
        "$slot = if ($existingSlot) { $existingSlot } else { [string]($maxSlot + 1) }\n"
        f"Set-ItemProperty -Path $flPath -Name $slot -Value '{forcelist_val}'\n"
        "$curRaw = (Get-ItemProperty -Path $base -Name 'ExtensionSettings' -ErrorAction SilentlyContinue).ExtensionSettings\n"
        "$settings = @{}\n"
        "if ($curRaw) {\n"
        "  try {\n"
        "    $parsed = $curRaw | ConvertFrom-Json\n"
        "    foreach ($pr in $parsed.PSObject.Properties) { $settings[$pr.Name] = $pr.Value }\n"
        "  } catch {}\n"
        "}\n"
        f"$entry = '{ext_entry_json}' | ConvertFrom-Json\n"
        f"$settings['{ext_id}'] = $entry\n"
        "$mergedJson = $settings | ConvertTo-Json -Depth 6 -Compress\n"
        "Set-ItemProperty -Path $base -Name 'ExtensionSettings' -Value $mergedJson\n"
        "Set-ItemProperty -Path $base -Name 'IncognitoModeAvailability' -Type DWord -Value 1\n"
        "Set-ItemProperty -Path $base -Name 'BrowserGuestModeEnabled' -Type DWord -Value 0\n"
        "Set-ItemProperty -Path $base -Name 'BrowserAddPersonEnabled' -Type DWord -Value 0\n"
        + tor_line
    )
    ok, err = _run_elevated_windows_ps1(ps1)
    if ok:
        consumer_note = (
            " (Note: on personal non-domain Windows PCs, Chrome/Edge may ignore local update URLs — "
            "if it doesn't appear after restarting, use Developer Mode → Load unpacked on extension-chromium/.)"
            if name in ("Google Chrome", "Microsoft Edge")
            else ""
        )
        return {
            "ok": True,
            "auto_installed": True,
            "ext_id": ext_id,
            "path": str(ext_dir),
            "message": (
                f"Installed Temperance Logger policy into {name} and disabled Incognito/Guest bypasses. "
                f"Restart {name} to activate.{consumer_note}"
            ),
        }
    return {"ok": False, "error": err or "Windows elevation was cancelled.", "path": str(ext_dir)}


def _merge_firefox_policies(existing_path: Path, install_url: str) -> str:
    obj: dict[str, Any] = {}
    if existing_path.exists():
        try:
            loaded = json.loads(existing_path.read_text(encoding="utf-8", errors="ignore"))
            if isinstance(loaded, dict):
                obj = loaded
        except Exception:
            obj = {}
    policies = obj.get("policies")
    if not isinstance(policies, dict):
        policies = {}
        obj["policies"] = policies

    ext_settings = policies.get("ExtensionSettings")
    if not isinstance(ext_settings, dict):
        ext_settings = {}
        policies["ExtensionSettings"] = ext_settings
    ext_settings[_FIREFOX_EXT_ID] = {
        "installation_mode": "force_installed",
        "install_url": install_url,
        "private_browsing": True,
    }

    extensions_sec = policies.get("Extensions")
    if not isinstance(extensions_sec, dict):
        extensions_sec = {}
        policies["Extensions"] = extensions_sec
    locked = extensions_sec.get("Locked")
    if not isinstance(locked, list):
        locked = []
    if _FIREFOX_EXT_ID not in locked:
        locked.append(_FIREFOX_EXT_ID)
    extensions_sec["Locked"] = locked

    prefs = policies.get("Preferences")
    if not isinstance(prefs, dict):
        prefs = {}
        policies["Preferences"] = prefs
    prefs["xpinstall.signatures.required"] = {"Value": False, "Status": "locked"}
    prefs["extensions.autoDisableScopes"] = {"Value": 0, "Status": "locked"}

    return json.dumps(obj, indent=2)


def _check_firefox_is_esr(exe: str) -> bool:
    if not exe or exe.startswith("flatpak:"):
        return False
    try:
        out = subprocess.run(
            [exe, "--version"],
            capture_output=True, text=True, timeout=3, creationflags=_NOWIN,
        ).stdout.lower()
        return any(tok in out for tok in ("esr", "dev", "nightly"))
    except Exception:
        return False


def _install_firefox_windows(browser: dict[str, str], ext_dir: Path) -> dict[str, Any]:
    name = browser.get("name", "Firefox")
    xpi = _build_firefox_xpi(ext_dir)
    _ensure_local_extension_server()
    exe_str = browser.get("exe", r"C:\Program Files\Mozilla Firefox\firefox.exe")
    exe = Path(exe_str)
    dist_dir = exe.parent / "distribution"
    policy_path = dist_dir / "policies.json"

    # Serve over local HTTP so sandboxed / permission-restricted profiles can fetch reliably
    policy_json = _merge_firefox_policies(policy_path, "http://127.0.0.1:8080/v2/extension.xpi")
    dist_str = str(dist_dir).replace("'", "''")
    pol_str = str(policy_path).replace("'", "''")
    ps1 = (
        "$ErrorActionPreference = 'Stop'\n"
        f"New-Item -ItemType Directory -Path '{dist_str}' -Force | Out-Null\n"
        "$pol = @'\n"
        f"{policy_json}\n"
        "'@\n"
        f"[IO.File]::WriteAllText('{pol_str}', $pol, [Text.Encoding]::UTF8)\n"
    )
    ok, err = _run_elevated_windows_ps1(ps1)
    if not ok:
        return {"ok": False, "error": f"Firefox policy install failed: {err}", "path": str(ext_dir / "manifest.json")}

    is_esr = _check_firefox_is_esr(exe_str)
    msg = (
        f"Force-installed Temperance Logger into {name} (including Private Browsing). Restart {name} to activate."
        if is_esr
        else (
            f"Installed Firefox enterprise policy + XPI. Note: standard Firefox Release requires "
            f"Mozilla-signed add-ons for permanent installs (Firefox ESR or Chrome/Brave/Edge auto-load immediately)."
        )
    )
    return {
        "ok": True,
        "auto_installed": is_esr,
        "path": str(ext_dir / "manifest.json"),
        "xpi": str(xpi),
        "message": msg,
    }


def _install_firefox_linux(browser: dict[str, str], ext_dir: Path) -> dict[str, Any]:
    name = browser.get("name", "Firefox")
    exe = str(browser.get("exe", "firefox"))
    if exe.startswith("flatpak:"):
        return {
            "ok": False,
            "error": (
                "Firefox is installed as a sandboxed Flatpak, which cannot read host /etc/firefox policies. "
                "Use native Firefox ESR or Chrome/Brave for automatic extension enforcement."
            ),
            "path": str(ext_dir / "manifest.json"),
        }

    xpi = _build_firefox_xpi(ext_dir)
    _ensure_local_extension_server()
    shared_dir = "/usr/local/share/temperance-v2"
    shared_xpi = f"{shared_dir}/temperance-v2.xpi"
    share_ext_dir = f"/usr/share/mozilla/extensions/{_FIREFOX_APP_GUID}"
    policy_path = Path("/etc/firefox/policies/policies.json")

    # Use local HTTP URL so Snap-confined Firefox can fetch the XPI (Snap blocks file:///usr/local/share/...)
    policy_json = _merge_firefox_policies(policy_path, "http://127.0.0.1:8080/v2/extension.xpi")

    lines = [
        f"mkdir -p {shlex.quote(shared_dir)} {shlex.quote(share_ext_dir)} /etc/firefox/policies",
        f"cp {shlex.quote(str(xpi))} {shlex.quote(shared_xpi)}",
        f"chmod 644 {shlex.quote(shared_xpi)}",
        f"cp {shlex.quote(str(xpi))} {shlex.quote(share_ext_dir + '/' + _FIREFOX_EXT_ID + '.xpi')}",
        f"chmod 644 {shlex.quote(share_ext_dir + '/' + _FIREFOX_EXT_ID + '.xpi')}",
        f"cat > {shlex.quote(str(policy_path))} << 'EOFFP'\n{policy_json}\nEOFFP",
        f"chmod 644 {shlex.quote(str(policy_path))}",
    ]

    ok, err = _run_elevated_linux("\n".join(lines))
    if not ok:
        return {"ok": False, "error": f"Firefox policy install failed: {err}", "path": str(ext_dir / "manifest.json")}

    is_esr = _check_firefox_is_esr(exe)
    if is_esr:
        msg = f"Force-installed Temperance Logger into {name}! Restart {name} to activate automatically."
    else:
        msg = (
            f"Installed Firefox enterprise policy + XPI. Note: standard Firefox Release requires "
            f"Mozilla-signed add-ons for permanent installs (Firefox ESR or Chrome/Brave auto-load unsigned immediately)."
        )
    return {
        "ok": True,
        "auto_installed": is_esr,
        "path": str(ext_dir / "manifest.json"),
        "xpi": str(xpi),
        "message": msg,
    }


def install_extension_for_browser(browser: dict[str, str]) -> dict[str, Any]:
    """
    True 1-click browser extension installation:
      - Chromium family (Chrome, Brave, Edge, Chromium, Vivaldi, Opera):
        Packs signed local CRX3 + writes OS Managed Policy + External Extension JSON
        pointing to 127.0.0.1:8080/v2/chrome-update.xml so the browser auto-installs
        and locks Temperance Logger with zero manual 'Load unpacked' steps.
      - Firefox:
        Packages XPI + installs /etc/firefox/policies/policies.json (instant on ESR/Dev).
    """
    family = browser.get("family", "chromium")

    if family == "firefox":
        ext_dir = get_firefox_ext_dir()
        if not ext_dir:
            return {"ok": False, "error": "Bundled extension-firefox folder not found."}
        if not IS_WINDOWS:
            return _install_firefox_linux(browser, ext_dir)
        return _install_firefox_windows(browser, ext_dir)

    ext_dir = get_chromium_ext_dir()
    if not ext_dir:
        return {"ok": False, "error": "Bundled extension-chromium folder not found."}

    try:
        if IS_WINDOWS:
            return _install_chromium_windows(browser, ext_dir)
        return _install_chromium_linux(browser, ext_dir)
    except Exception as e:
        return {"ok": False, "error": str(e), "path": str(ext_dir)}
