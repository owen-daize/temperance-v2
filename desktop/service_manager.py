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
  - Writes a lightweight self-restarting watchdog wrapper script and registers a
    Task Scheduler task (`TemperanceV2Logger`) with `RestartOnFailure` (every 1m,
    999 retries), no battery stop, and no execution time limit, then starts it.
"""

from __future__ import annotations

import os
import shlex
import subprocess
import sys
import urllib.request
from pathlib import Path
from typing import Any

from desktop import store

IS_WINDOWS = sys.platform == "win32"
_NOWIN = subprocess.CREATE_NO_WINDOW if IS_WINDOWS else 0
SERVICE_NAME = "temperance-v2.service"
WIN_TASK_NAME = "TemperanceV2Logger"


def _repo_root() -> Path:
    return Path(__file__).resolve().parent.parent


def _python_exe() -> str:
    if IS_WINDOWS:
        # Prefer pythonw.exe so the background daemon has no console window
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
    py = _python_exe()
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

    # Best-effort enable-linger so service can keep running even across session transitions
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

    # If the unit file changed while already active, restart so updated env/code takes effect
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
    py = _python_exe()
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
# Windows Task Scheduler (with RestartOnFailure) + watchdog wrapper
# ---------------------------------------------------------------------------

def _install_windows_task() -> dict[str, Any]:
    workdir = str(_repo_root())
    py = _python_exe()
    data_dir = str(store.get_data_dir())

    wrapper = store.get_data_dir() / "run_daemon_watchdog.bat"
    wrapper.write_text(
        "@echo off\r\n"
        f'set "TEMPERANCE_V2_DATA_DIR={data_dir}"\r\n'
        f'cd /d "{workdir}"\r\n'
        ":loop\r\n"
        f'"{py}" -m desktop.logger_daemon\r\n'
        "timeout /t 5 /nobreak >nul\r\n"
        "goto loop\r\n",
        encoding="utf-8",
    )

    # Task XML with RestartOnFailure + no battery stop + unlimited run duration
    task_xml = store.get_data_dir() / "temperance_v2_task.xml"
    task_xml.write_text(
        '<?xml version="1.0" encoding="UTF-16"?>\r\n'
        '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">\r\n'
        '  <Triggers>\r\n'
        '    <LogonTrigger><Enabled>true</Enabled></LogonTrigger>\r\n'
        '  </Triggers>\r\n'
        '  <Settings>\r\n'
        '    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>\r\n'
        '    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>\r\n'
        '    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>\r\n'
        '    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>\r\n'
        '    <AllowHardTerminate>false</AllowHardTerminate>\r\n'
        '    <RestartOnFailure>\r\n'
        '      <Interval>PT1M</Interval>\r\n'
        '      <Count>999</Count>\r\n'
        '    </RestartOnFailure>\r\n'
        '    <Hidden>true</Hidden>\r\n'
        '    <Enabled>true</Enabled>\r\n'
        '  </Settings>\r\n'
        '  <Actions Context="Author">\r\n'
        '    <Exec>\r\n'
        '      <Command>cmd.exe</Command>\r\n'
        f'      <Arguments>/c "{wrapper}"</Arguments>\r\n'
        f'      <WorkingDirectory>{workdir}</WorkingDirectory>\r\n'
        '    </Exec>\r\n'
        '  </Actions>\r\n'
        '</Task>\r\n',
        encoding="utf-16",
    )

    r = subprocess.run(
        ["schtasks", "/Create", "/F", "/TN", WIN_TASK_NAME, "/XML", str(task_xml)],
        capture_output=True, text=True, timeout=10, creationflags=_NOWIN,
    )
    autostart_ok = r.returncode == 0
    if not autostart_ok:
        # Fallback to simple ONLOGON creation if XML import was rejected
        r2 = subprocess.run(
            [
                "schtasks", "/Create", "/F", "/TN", WIN_TASK_NAME,
                "/TR", f'cmd.exe /c "{wrapper}"', "/SC", "ONLOGON",
            ],
            capture_output=True, text=True, timeout=10, creationflags=_NOWIN,
        )
        autostart_ok = r2.returncode == 0

    if not is_daemon_responding():
        subprocess.Popen(
            ["cmd.exe", "/c", str(wrapper)],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=_NOWIN | subprocess.DETACHED_PROCESS,
        )

    return {
        "ok": True,
        "mode": "windows-task",
        "autostart": autostart_ok,
        "wrapper": str(wrapper),
    }


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def ensure_daemon_service_running() -> dict[str, Any]:
    """
    Idempotently install/enable autostart + auto-restart and ensure the
    background logger daemon is running right now.
    """
    store.init_db()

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
        autostart = False
        try:
            r = subprocess.run(
                ["schtasks", "/Query", "/TN", WIN_TASK_NAME],
                capture_output=True, timeout=4, creationflags=_NOWIN,
            )
            autostart = r.returncode == 0
        except Exception:
            pass
        return {"running": running, "autostart": autostart, "mode": "windows-task"}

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
