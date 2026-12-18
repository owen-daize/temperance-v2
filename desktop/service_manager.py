"""
Temperance v2 — Cross-Platform Background Service & Autostart Manager.

Ensures that once a user links their device (or resumes logging), the passive
`desktop.logger_daemon` is:
  1. Running immediately in the background.
  2. Registered to auto-start on login/boot.
  3. Configured to auto-restart indefinitely if killed or crashed (anti-circumvention).

Linux:
  - If the system-wide `/etc/systemd/system/temperance-v2.service` is already
    installed, uses/starts it (avoiding duplicate daemons on port 8080).
  - Otherwise installs & enables a user-level systemd service at
    `~/.config/systemd/user/temperance-v2.service` (`Restart=always`,
    `StartLimitIntervalSec=0`), inheriting the active desktop session's
    `DISPLAY` / `WAYLAND_DISPLAY` / `XDG_RUNTIME_DIR` / `DBUS_SESSION_BUS_ADDRESS`.
  - Falls back to `~/.config/autostart/temperance-v2-daemon.desktop` + a detached
    self-restarting watchdog process on non-systemd Linux environments.

Windows:
  - Runs a 100% windowless pure-Python watchdog (`pythonw.exe -m desktop.service_manager --watchdog`)
    protected by a single-instance named Windows Mutex so killing `logger_daemon` in Task
    Manager restarts it in 3 seconds (and immediately triggers a tamper alert).
  - Registers a Task Scheduler task (`TemperanceV2Logger`) via UTF-16 XML with
    `RestartOnFailure` (every 1m, 999 retries), `DisallowStartIfOnBatteries=false`,
    `StopIfGoingOnBatteries=false`, `ExecutionTimeLimit=PT0S`, and `AllowHardTerminate=false`
    so even killing the watchdog itself brings it back automatically.
  - Also registers a belt-and-suspenders `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run`
    entry so logon autostart survives even if Task Scheduler is restricted.
"""

from __future__ import annotations

import os
import shlex
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from typing import Any

from desktop import store

IS_WINDOWS = sys.platform == "win32"
_NOWIN = subprocess.CREATE_NO_WINDOW if IS_WINDOWS else 0
SERVICE_NAME = "temperance-v2.service"
WIN_TASK_NAME = "TemperanceV2Logger"
WIN_RUN_REG_PATH = r"Software\Microsoft\Windows\CurrentVersion\Run"


def _repo_root() -> Path:
    return Path(__file__).resolve().parent.parent


def _python_exe(windowless: bool = True) -> str:
    if IS_WINDOWS and windowless:
        cand = Path(sys.executable).with_name("pythonw.exe")
        if cand.exists():
            return str(cand)
    return sys.executable


def is_daemon_responding(timeout: float = 1.0) -> bool:
    """Return True if the local Temperance daemon HTTP endpoint is answering."""
    try:
        with urllib.request.urlopen("http://127.0.0.1:8080/v2/status", timeout=timeout) as resp:
            return resp.status == 200
    except Exception:
        return False


# ---------------------------------------------------------------------------
# Linux systemd --user + XDG autostart fallback
# ---------------------------------------------------------------------------

def _has_system_service() -> bool:
    return Path(f"/etc/systemd/system/{SERVICE_NAME}").exists()


def _system_service_active() -> bool:
    try:
        r = subprocess.run(
            ["systemctl", "is-active", SERVICE_NAME],
            capture_output=True, text=True, timeout=3,
        )
        return r.returncode == 0 and r.stdout.strip() == "active"
    except Exception:
        return False


def _user_systemd_available() -> bool:
    try:
        r = subprocess.run(
            ["systemctl", "--user", "show-environment"],
            capture_output=True, text=True, timeout=3,
        )
        return r.returncode == 0
    except Exception:
        return False


def _user_unit_path() -> Path:
    return Path.home() / ".config" / "systemd" / "user" / SERVICE_NAME


def _install_linux_user_service() -> dict[str, Any]:
    """Install, enable, and start `~/.config/systemd/user/temperance-v2.service`."""
    unit_path = _user_unit_path()
    unit_path.parent.mkdir(parents=True, exist_ok=True)

    workdir = str(_repo_root())
    py = _python_exe(windowless=False)
    data_dir = str(store.get_data_dir())

    env_lines = [f"Environment=TEMPERANCE_V2_DATA_DIR={data_dir}"]
    for var in ("DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS"):
        val = os.environ.get(var)
        if val:
            env_lines.append(f"Environment={var}={val}")
    if not os.environ.get("DISPLAY") and not os.environ.get("WAYLAND_DISPLAY"):
        env_lines.append("Environment=DISPLAY=:0")

    unit_text = (
        "[Unit]\n"
        "Description=Temperance v2 Daily Accountability Logger\n"
        "After=network-online.target graphical-session.target\n"
        "Wants=network-online.target\n"
        "StartLimitIntervalSec=0\n"
        "\n"
        "[Service]\n"
        "Type=simple\n"
        f"WorkingDirectory={workdir}\n"
        + "\n".join(env_lines) + "\n"
        f"ExecStart={shlex.quote(py)} -m desktop.logger_daemon\n"
        "Restart=always\n"
        "RestartSec=5\n"
        "\n"
        "[Install]\n"
        "WantedBy=default.target\n"
    )

    changed = True
    if unit_path.exists():
        try:
            changed = unit_path.read_text(encoding="utf-8") != unit_text
        except Exception:
            changed = True
    if changed:
        unit_path.write_text(unit_text, encoding="utf-8")

    # Import live graphical session vars into systemd --user manager (best effort)
    subprocess.run(
        [
            "systemctl", "--user", "import-environment",
            "DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY", "XDG_SESSION_TYPE",
        ],
        capture_output=True, timeout=4,
    )
    subprocess.run(["systemctl", "--user", "daemon-reload"], capture_output=True, timeout=5)
    enable_r = subprocess.run(
        ["systemctl", "--user", "enable", "--now", SERVICE_NAME],
        capture_output=True, text=True, timeout=10,
    )

    # Best-effort enable-linger so service can keep running across session transitions
    try:
        subprocess.run(["loginctl", "enable-linger", os.environ.get("USER", "")], capture_output=True, timeout=4)
    except Exception:
        pass

    if enable_r.returncode != 0:
        return {
            "ok": False,
            "mode": "systemd-user",
            "error": (enable_r.stderr or enable_r.stdout or "systemctl enable failed").strip(),
        }

    if changed:
        subprocess.run(["systemctl", "--user", "restart", SERVICE_NAME], capture_output=True, timeout=10)

    return {
        "ok": True,
        "mode": "systemd-user",
        "autostart": True,
        "unit_path": str(unit_path),
    }


def _install_linux_xdg_autostart() -> dict[str, Any]:
    """Fallback for non-systemd Linux desktops: XDG autostart + detached watchdog."""
    autostart_dir = Path.home() / ".config" / "autostart"
    autostart_dir.mkdir(parents=True, exist_ok=True)
    desktop_file = autostart_dir / "temperance-v2-daemon.desktop"

    workdir = str(_repo_root())
    py = _python_exe(windowless=False)
    data_dir = str(store.get_data_dir())

    wrapper = store.get_data_dir() / "run_daemon_watchdog.sh"
    wrapper.write_text(
        "#!/usr/bin/env bash\n"
        f"export TEMPERANCE_V2_DATA_DIR={shlex.quote(data_dir)}\n"
        f"cd {shlex.quote(workdir)}\n"
        "while true; do\n"
        f"  {shlex.quote(py)} -m desktop.logger_daemon\n"
        "  sleep 5\n"
        "done\n",
        encoding="utf-8",
    )
    wrapper.chmod(0o755)

    desktop_file.write_text(
        "[Desktop Entry]\n"
        "Type=Application\n"
        "Name=Temperance v2 Logger Daemon\n"
        "Comment=Background daily accountability logger\n"
        f"Exec={shlex.quote(str(wrapper))}\n"
        "Hidden=false\n"
        "NoDisplay=true\n"
        "X-GNOME-Autostart-enabled=true\n",
        encoding="utf-8",
    )

    if not is_daemon_responding():
        subprocess.Popen(
            [str(wrapper)],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )

    return {
        "ok": True,
        "mode": "xdg-autostart",
        "autostart": True,
        "desktop_file": str(desktop_file),
    }


# ---------------------------------------------------------------------------
# Windows Task Scheduler (RestartOnFailure) + HKCU Run + Pure-Python Watchdog
# ---------------------------------------------------------------------------

def _is_windows_admin() -> bool:
    if not IS_WINDOWS:
        return False
    try:
        import ctypes
        return bool(ctypes.windll.shell32.IsUserAnAdmin())
    except Exception:
        return False


def _xml_escape(text: str) -> str:
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def _set_windows_hkcu_run(command_line: str) -> bool:
    """Register HKCU\\...\\Run logon backup (works without admin rights)."""
    if not IS_WINDOWS:
        return False
    try:
        import winreg  # type: ignore
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, WIN_RUN_REG_PATH) as k:
            winreg.SetValueEx(k, WIN_TASK_NAME, 0, winreg.REG_SZ, command_line)
        return True
    except Exception:
        return False


def _has_windows_hkcu_run() -> bool:
    if not IS_WINDOWS:
        return False
    try:
        import winreg  # type: ignore
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, WIN_RUN_REG_PATH) as k:
            val, _ = winreg.QueryValueEx(k, WIN_TASK_NAME)
            return bool(val)
    except Exception:
        return False


def _install_windows_task() -> dict[str, Any]:
    workdir = str(_repo_root())
    pyw = _python_exe(windowless=True)
    data_dir = str(store.get_data_dir())
    is_admin = _is_windows_admin()

    # Pass explicit --data-dir so the watchdog always targets the exact right DB even
    # when launched by Task Scheduler or HKCU\Run without inherited env vars.
    args = f'-m desktop.service_manager --watchdog --data-dir "{data_dir}"'
    run_cmd = f'"{pyw}" {args}'

    principals_xml = (
        "  <Principals>\n"
        '    <Principal id="Author">\n'
        "      <LogonType>InteractiveToken</LogonType>\n"
        f"      <RunLevel>{'HighestAvailable' if is_admin else 'LeastPrivilege'}</RunLevel>\n"
        "    </Principal>\n"
        "  </Principals>\n"
    )

    task_xml = store.get_data_dir() / "temperance_v2_task.xml"
    task_xml.write_text(
        '<?xml version="1.0" encoding="UTF-16"?>\r\n'
        '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">\r\n'
        "  <Triggers>\r\n"
        "    <LogonTrigger><Enabled>true</Enabled></LogonTrigger>\r\n"
        "  </Triggers>\r\n"
        f"{principals_xml}"
        "  <Settings>\r\n"
        "    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>\r\n"
        "    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>\r\n"
        "    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>\r\n"
        "    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>\r\n"
        "    <AllowHardTerminate>false</AllowHardTerminate>\r\n"
        "    <RestartOnFailure>\r\n"
        "      <Interval>PT1M</Interval>\r\n"
        "      <Count>999</Count>\r\n"
        "    </RestartOnFailure>\r\n"
        "    <Hidden>true</Hidden>\r\n"
        "    <Enabled>true</Enabled>\r\n"
        "  </Settings>\r\n"
        '  <Actions Context="Author">\r\n'
        "    <Exec>\r\n"
        f"      <Command>{_xml_escape(pyw)}</Command>\r\n"
        f"      <Arguments>{_xml_escape(args)}</Arguments>\r\n"
        f"      <WorkingDirectory>{_xml_escape(workdir)}</WorkingDirectory>\r\n"
        "    </Exec>\r\n"
        "  </Actions>\r\n"
        "</Task>\r\n",
        encoding="utf-16",
    )

    r = subprocess.run(
        ["schtasks", "/Create", "/F", "/TN", WIN_TASK_NAME, "/XML", str(task_xml)],
        capture_output=True, text=True, timeout=15, creationflags=_NOWIN,
    )
    task_ok = r.returncode == 0
    if not task_ok:
        r2 = subprocess.run(
            ["schtasks", "/Create", "/F", "/TN", WIN_TASK_NAME, "/TR", run_cmd, "/SC", "ONLOGON"],
            capture_output=True, text=True, timeout=15, creationflags=_NOWIN,
        )
        task_ok = r2.returncode == 0

    # Belt-and-suspenders HKCU\...\Run entry (always succeeds without UAC)
    run_reg_ok = _set_windows_hkcu_run(run_cmd)

    # Start the windowless watchdog right now if daemon is not already responding
    if not is_daemon_responding():
        env = os.environ.copy()
        env["TEMPERANCE_V2_DATA_DIR"] = data_dir
        subprocess.Popen(
            [pyw, "-m", "desktop.service_manager", "--watchdog", "--data-dir", data_dir],
            cwd=workdir,
            env=env,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=_NOWIN | subprocess.DETACHED_PROCESS,
        )

    return {
        "ok": True,
        "mode": "windows-task" if task_ok else "windows-run-key",
        "autostart": task_ok or run_reg_ok,
        "task_registered": task_ok,
        "run_key_registered": run_reg_ok,
    }


def _acquire_windows_mutex() -> Any | None:
    """Ensure only one Windows watchdog instance runs at a time."""
    if not IS_WINDOWS:
        return True
    try:
        import ctypes
        kernel32 = ctypes.windll.kernel32
        handle = kernel32.CreateMutexW(None, False, "Local\\TemperanceV2WatchdogMutex")
        ERROR_ALREADY_EXISTS = 183
        if not handle or kernel32.GetLastError() == ERROR_ALREADY_EXISTS:
            if handle:
                kernel32.CloseHandle(handle)
            return None
        return handle
    except Exception:
        return True


def run_watchdog_loop(data_dir: str | None = None) -> None:
    """
    Windowless self-restarting supervisor for `desktop.logger_daemon`.
    Used primarily on Windows (under `pythonw.exe`) so killing the daemon in Task
    Manager brings it back within 3 seconds with zero flashing console windows.
    """
    if data_dir:
        os.environ["TEMPERANCE_V2_DATA_DIR"] = data_dir

    mutex = _acquire_windows_mutex()
    if mutex is None:
        return  # another watchdog is already supervising

    workdir = str(_repo_root())
    py = _python_exe(windowless=True)
    env = os.environ.copy()
    if data_dir:
        env["TEMPERANCE_V2_DATA_DIR"] = data_dir

    while True:
        # If another daemon instance is already healthy on port 8080, wait quietly
        if is_daemon_responding(timeout=1.0):
            time.sleep(5.0)
            continue
        try:
            proc = subprocess.Popen(
                [py, "-m", "desktop.logger_daemon"],
                cwd=workdir,
                env=env,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=_NOWIN if IS_WINDOWS else 0,
            )
            proc.wait()
        except Exception:
            pass
        time.sleep(3.0)


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def ensure_app_menu_shortcut() -> None:
    """
    Ensure 'Temperance' appears in the OS application launcher / search menu
    (Linux ~/.local/share/applications and Windows Start Menu Programs).
    """
    workdir = _repo_root()
    data_dir = str(store.get_data_dir())
    assets_dir = workdir / "desktop" / "assets"

    if IS_WINDOWS:
        try:
            appdata = os.environ.get("APPDATA", "")
            if not appdata:
                return
            lnk = Path(appdata) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Temperance.lnk"
            if lnk.exists():
                return
            pyw = _python_exe(windowless=True)
            ico = assets_dir / "temperance.ico"
            ps_cmd = (
                "$ws = New-Object -ComObject WScript.Shell; "
                f"$s = $ws.CreateShortcut('{str(lnk).replace(chr(39), chr(39)*2)}'); "
                f"$s.TargetPath = '{pyw.replace(chr(39), chr(39)*2)}'; "
                "$s.Arguments = '-m desktop.app_ui'; "
                f"$s.WorkingDirectory = '{str(workdir).replace(chr(39), chr(39)*2)}'; "
                + (f"$s.IconLocation = '{str(ico).replace(chr(39), chr(39)*2)}'; " if ico.exists() else "")
                + "$s.Save()"
            )
            subprocess.run(
                ["powershell", "-NoProfile", "-Command", ps_cmd],
                capture_output=True, timeout=10, creationflags=_NOWIN,
            )
        except Exception:
            pass
        return

    # Linux: skip user shortcut only if a system-wide entry already exists
    if Path("/usr/share/applications/temperance-v2.desktop").exists():
        return
    try:
        apps_dir = Path.home() / ".local" / "share" / "applications"
        apps_dir.mkdir(parents=True, exist_ok=True)
        icon_val = "temperance"
        png_src = assets_dir / "temperance-256.png"
        svg_src = assets_dir / "temperance.svg"
        if png_src.exists():
            icon_dir = Path.home() / ".local" / "share" / "icons" / "hicolor" / "256x256" / "apps"
            icon_dir.mkdir(parents=True, exist_ok=True)
            dst = icon_dir / "temperance.png"
            shutil.copy2(png_src, dst)
            icon_val = str(dst)
        if svg_src.exists():
            svg_dir = Path.home() / ".local" / "share" / "icons" / "hicolor" / "scalable" / "apps"
            svg_dir.mkdir(parents=True, exist_ok=True)
            shutil.copy2(svg_src, svg_dir / "temperance.svg")

        py = _python_exe(windowless=False)
        entry = apps_dir / "temperance-v2.desktop"
        entry.write_text(
            "[Desktop Entry]\n"
            "Type=Application\n"
            "Name=Temperance\n"
            "GenericName=Accountability Logger\n"
            "Comment=Daily AI Accountability Logger & Readiness Audit\n"
            f"Path={workdir}\n"
            f"Exec=env TEMPERANCE_V2_DATA_DIR={shlex.quote(data_dir)} {shlex.quote(py)} -m desktop.app_ui\n"
            f"Icon={icon_val}\n"
            "StartupWMClass=Temperance\n"
            "Terminal=false\n"
            "Categories=Utility;\n"
            "Keywords=temperance;accountability;logger;\n",
            encoding="utf-8",
        )
        entry.chmod(0o755)
        subprocess.run(
            ["update-desktop-database", str(apps_dir)],
            capture_output=True, timeout=5,
        )
    except Exception:
        pass


def ensure_daemon_service_running() -> dict[str, Any]:
    """
    Idempotently install/enable autostart + auto-restart and ensure the
    background logger daemon is running right now.
    """
    store.init_db()
    ensure_app_menu_shortcut()

    if IS_WINDOWS:
        return _install_windows_task()

    # Linux: if system-wide service is installed and already active, don't duplicate
    if _has_system_service() and _system_service_active():
        return {"ok": True, "mode": "systemd-system", "autostart": True}

    if _user_systemd_available():
        res = _install_linux_user_service()
        if res.get("ok"):
            return res

    return _install_linux_xdg_autostart()


def get_service_health() -> dict[str, Any]:
    """Inspect whether autostart is configured and whether the daemon is currently up."""
    running = is_daemon_responding(timeout=0.8)
    if IS_WINDOWS:
        task_ok = False
        try:
            r = subprocess.run(
                ["schtasks", "/Query", "/TN", WIN_TASK_NAME],
                capture_output=True, timeout=4, creationflags=_NOWIN,
            )
            task_ok = r.returncode == 0
        except Exception:
            pass
        run_ok = _has_windows_hkcu_run()
        return {
            "running": running,
            "autostart": task_ok or run_ok,
            "mode": "windows-task" if task_ok else ("windows-run-key" if run_ok else "none"),
        }

    if _has_system_service():
        return {
            "running": running or _system_service_active(),
            "autostart": True,
            "mode": "systemd-system",
        }

    unit = _user_unit_path()
    if unit.exists() and _user_systemd_available():
        enabled = False
        try:
            r = subprocess.run(
                ["systemctl", "--user", "is-enabled", SERVICE_NAME],
                capture_output=True, text=True, timeout=3,
            )
            enabled = r.returncode == 0 and r.stdout.strip() == "enabled"
        except Exception:
            pass
        return {"running": running, "autostart": enabled, "mode": "systemd-user"}

    xdg = Path.home() / ".config" / "autostart" / "temperance-v2-daemon.desktop"
    return {
        "running": running,
        "autostart": xdg.exists(),
        "mode": "xdg-autostart" if xdg.exists() else "none",
    }


def _cli() -> None:
    import argparse

    parser = argparse.ArgumentParser(description="Temperance v2 Service & Watchdog Manager")
    parser.add_argument("--install", action="store_true", help="Install/enable autostart service and start daemon")
    parser.add_argument("--watchdog", action="store_true", help="Run windowless self-restarting daemon watchdog")
    parser.add_argument("--status", action="store_true", help="Print JSON service health")
    parser.add_argument("--data-dir", default=None, help="Explicit TEMPERANCE_V2_DATA_DIR override")
    ns = parser.parse_args()

    if ns.data_dir:
        os.environ["TEMPERANCE_V2_DATA_DIR"] = ns.data_dir

    if ns.watchdog:
        run_watchdog_loop(ns.data_dir)
    elif ns.install:
        import json
        res = ensure_daemon_service_running()
        print(json.dumps(res))
        sys.exit(0 if res.get("ok") else 1)
    else:
        import json
        print(json.dumps(get_service_health()))


if __name__ == "__main__":
    _cli()
