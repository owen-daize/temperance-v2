"""
Temperance v2 — First-Time Onboarding Circumvention Risk Scanner (Linux & Windows).

Performs a strictly read-only inventory of surfaces that could intentionally or
accidentally bypass daily activity logging:
  - Dual-boot / alternate OS partitions & UEFI boot entries
  - Virtualization / containers / WSL (VirtualBox, QEMU, VMware, Docker, WSL)
  - Installed web browsers (especially privacy/unlogged browsers like Tor/LibreWolf)
  - VPN, proxy, and torrent tools
  - OS user accounts and admin/sudo privileges

Sends the inventory to `POST /api/v2/audit` so the AI returns practical,
non-judgmental readiness recommendations for the user and accountability partner.
"""

from __future__ import annotations

import json
import os
import platform
import shutil
import subprocess
import sys
from typing import Any

import requests

from desktop import store

IS_WINDOWS = sys.platform == "win32"
_NOWIN = subprocess.CREATE_NO_WINDOW if IS_WINDOWS else 0

_KNOWN_BROWSERS = [
    ("chrome", ["google-chrome", "google-chrome-stable", "chrome", "chrome.exe"]),
    ("chromium", ["chromium", "chromium-browser"]),
    ("brave", ["brave-browser", "brave", "brave.exe"]),
    ("edge", ["microsoft-edge", "microsoft-edge-stable", "msedge.exe"]),
    ("firefox", ["firefox", "firefox-esr", "firefox.exe"]),
    ("vivaldi", ["vivaldi", "vivaldi-stable", "vivaldi.exe"]),
    ("opera", ["opera", "opera.exe"]),
    ("tor-browser", ["torbrowser-launcher", "tor-browser", "tor.exe"]),
    ("librewolf", ["librewolf", "librewolf.exe"]),
    ("epiphany", ["epiphany", "epiphany-browser"]),
    ("falkon", ["falkon"]),
    ("midori", ["midori"]),
]

_VM_AND_CONTAINER_TOOLS = [
    "virtualbox", "VBoxManage", "qemu-system-x86_64", "virt-manager",
    "vmware", "vmplayer", "docker", "podman", "wsl", "wsl.exe", "multipass",
]

_VPN_AND_NETWORK_TOOLS = [
    "openvpn", "wireguard", "wg", "tailscale", "mullvad", "nordvpn",
    "protonvpn", "protonvpn-cli", "windscribe", "tor", "proxychains",
    "proxychains4", "qbittorrent", "transmission-gtk", "deluge",
]


def _run_cmd(cmd: list[str], timeout: int = 5) -> str:
    try:
        r = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout,
            creationflags=_NOWIN,
        )
        return (r.stdout or "").strip()
    except Exception:
        return ""


def _detect_binaries(candidates: list[str]) -> list[str]:
    found = []
    for name in candidates:
        if shutil.which(name):
            found.append(name)
    return sorted(set(found))


def _detect_browsers() -> list[str]:
    found = []
    for label, bins in _KNOWN_BROWSERS:
        if any(shutil.which(b) for b in bins):
            found.append(label)

    # Also check common Windows install paths
    if IS_WINDOWS:
        win_checks = {
            "chrome": [r"C:\Program Files\Google\Chrome\Application\chrome.exe"],
            "edge": [r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"],
            "firefox": [r"C:\Program Files\Mozilla Firefox\firefox.exe"],
            "brave": [r"C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe"],
            "opera": [os.path.expandvars(r"%LOCALAPPDATA%\Programs\Opera\opera.exe")],
            "tor-browser": [os.path.expandvars(r"%USERPROFILE%\Desktop\Tor Browser\Browser\firefox.exe")],
        }
        for label, paths in win_checks.items():
            if label not in found and any(os.path.exists(p) for p in paths):
                found.append(label)

    return sorted(set(found))


def _detect_dual_boot_and_disks() -> dict[str, Any]:
    if IS_WINDOWS:
        bcd = _run_cmd(["bcdedit", "/enum", "firmware"])
        os_entries = [line.strip() for line in bcd.splitlines() if "description" in line.lower()]
        wsl_list = _run_cmd(["wsl", "--list", "--quiet"])
        return {
            "boot_entries": os_entries[:20],
            "wsl_distros": [d.strip() for d in wsl_list.splitlines() if d.strip()],
        }

    # Linux
    efi = _run_cmd(["efibootmgr"])
    boot_entries = [
        line.strip() for line in efi.splitlines()
        if line.strip().startswith("Boot0") or line.strip().startswith("BootOrder")
    ]
    lsblk = _run_cmd(["lsblk", "-o", "NAME,FSTYPE,SIZE,MOUNTPOINT,LABEL", "-nr"])
    other_os_hints = [
        line for line in lsblk.splitlines()
        if any(fs in line.lower() for fs in ("ntfs", "ext4", "btrfs", "apfs"))
    ]
    return {
        "efi_boot_entries": boot_entries[:20],
        "partitions_summary": other_os_hints[:25],
    }


def _detect_user_accounts() -> list[str]:
    if IS_WINDOWS:
        out = _run_cmd(["net", "user"])
        return [line.strip() for line in out.splitlines()[4:-2] if line.strip()][:20]
    try:
        import pwd
        return [
            u.pw_name
            for u in pwd.getpwall()
            if (u.pw_uid >= 1000 and u.pw_uid < 60000) or u.pw_name == "root"
        ]
    except Exception:
        return []


def collect_inventory() -> dict[str, Any]:
    """Collect a read-only device inventory for the AI onboarding audit."""
    return {
        "os": platform.system(),
        "os_release": platform.release(),
        "os_version": platform.version(),
        "hostname": platform.node(),
        "installed_browsers": _detect_browsers(),
        "virtualization_and_containers": _detect_binaries(_VM_AND_CONTAINER_TOOLS),
        "vpn_proxy_torrent_tools": _detect_binaries(_VPN_AND_NETWORK_TOOLS),
        "boot_and_partitions": _detect_dual_boot_and_disks(),
        "user_accounts": _detect_user_accounts(),
    }


def run_and_upload_audit() -> dict[str, Any]:
    """Run the read-only onboarding scan and POST it to `/api/v2/audit`."""
    store.init_db()
    api_url = store.get_setting("web_api_url", "https://temperance-app.vercel.app").rstrip("/")
    api_key = store.get_setting("web_api_key", "")
    if not api_key:
        return {"ok": False, "error": "Device is not linked yet. Sign in to link this device first."}

    inventory = collect_inventory()
    plat = "windows" if IS_WINDOWS else "linux"

    try:
        resp = requests.post(
            f"{api_url}/api/v2/audit",
            headers={"x-api-key": api_key, "Content-Type": "application/json"},
            json={"platform": plat, "inventory": inventory},
            timeout=60,
        )
        data = resp.json()
        if resp.status_code != 200:
            return {"ok": False, "error": data.get("error", f"HTTP {resp.status_code}")}
        return {"ok": True, **data}
    except Exception as e:
        return {"ok": False, "error": str(e)}


if __name__ == "__main__":
    print(json.dumps(collect_inventory(), indent=2))
