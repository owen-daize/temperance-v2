#!/usr/bin/env bash
set -euo pipefail

# Temperance v2 — Linux Uninstaller (sends immediate partner alert before removal)

if [[ $EUID -ne 0 ]]; then
  echo "Please run with sudo: sudo bash desktop/uninstall_linux.sh"
  exit 1
fi

INSTALL_DIR="/opt/temperance-v2"
DATA_DIR="/var/lib/accountability/v2"

# Notify accountability partner immediately before removing service
if [[ -x "$INSTALL_DIR/venv/bin/python" ]]; then
  echo "Notifying accountability partner of uninstall..."
  TEMPERANCE_V2_DATA_DIR="$DATA_DIR" PYTHONPATH="$INSTALL_DIR" \
    "$INSTALL_DIR/venv/bin/python" -c \
    "from desktop import store, logger_daemon; store.init_db(); logger_daemon.notify_logging_state('stop_by_user', 'Temperance v2 was uninstalled on Linux')" \
    || true
fi

systemctl disable --now temperance-v2.service 2>/dev/null || true
rm -f /etc/systemd/system/temperance-v2.service
rm -f /usr/share/applications/temperance-v2.desktop
rm -f /usr/share/icons/hicolor/256x256/apps/temperance.png
rm -f /usr/share/icons/hicolor/scalable/apps/temperance.svg
systemctl daemon-reload

# Remove Chromium/Brave/Edge/Vivaldi/Opera managed policies and packed CRX files
rm -f \
  /etc/opt/chrome/policies/managed/temperance-v2.json \
  /etc/brave/policies/managed/temperance-v2.json \
  /etc/chromium/policies/managed/temperance-v2.json \
  /var/snap/chromium/current/policies/managed/temperance-v2.json \
  /etc/opt/edge/policies/managed/temperance-v2.json \
  /etc/opt/vivaldi/policies/managed/temperance-v2.json \
  /etc/opt/opera/policies/managed/temperance-v2.json
rm -rf /usr/local/share/temperance-v2
rm -f "/usr/share/mozilla/extensions/{ec8030f7-c20a-464f-9b0e-13a3a9e97384}/smartwatch@temperance.local.xpi"

# Clean Temperance extension entry from /etc/firefox/policies/policies.json without clobbering unrelated policies
if [[ -f /etc/firefox/policies/policies.json ]] && command -v python3 >/dev/null 2>&1; then
  python3 - <<'PYEOF' || true
import json
from pathlib import Path
p = Path("/etc/firefox/policies/policies.json")
try:
    data = json.loads(p.read_text(encoding="utf-8"))
    pol = data.get("policies", {})
    ext = pol.get("ExtensionSettings", {})
    ext.pop("smartwatch@temperance.local", None)
    if not ext:
        pol.pop("ExtensionSettings", None)
    if not pol:
        p.unlink(missing_ok=True)
    else:
        data["policies"] = pol
        p.write_text(json.dumps(data, indent=2), encoding="utf-8")
except Exception:
    pass
PYEOF
fi

# Clean per-user systemd unit & launcher if present
TARGET_USER="${SUDO_USER:-$(logname 2>/dev/null || echo "")}"
if [[ -n "$TARGET_USER" && "$TARGET_USER" != "root" && -d "/home/$TARGET_USER" ]]; then
  TARGET_UID="$(id -u "$TARGET_USER" 2>/dev/null || echo "")"
  if [[ -n "$TARGET_UID" ]]; then
    sudo -u "$TARGET_USER" XDG_RUNTIME_DIR="/run/user/$TARGET_UID" \
      systemctl --user disable --now temperance-v2.service >/dev/null 2>&1 || true
  fi
  rm -f "/home/$TARGET_USER/.config/systemd/user/temperance-v2.service" \
        "/home/$TARGET_USER/.config/autostart/temperance-v2-daemon.desktop" \
        "/home/$TARGET_USER/.local/share/applications/temperance-v2.desktop"
fi

update-desktop-database /usr/share/applications >/dev/null 2>&1 || true
gtk-update-icon-cache -f -t /usr/share/icons/hicolor >/dev/null 2>&1 || true
rm -rf "$INSTALL_DIR" "$DATA_DIR"

echo "Temperance v2 removed."
