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
systemctl daemon-reload
rm -rf "$INSTALL_DIR" "$DATA_DIR"

echo "Temperance v2 removed."
