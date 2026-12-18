#!/usr/bin/env bash
set -euo pipefail

# Temperance v2 — Linux Installer (systemd service + minimal desktop UI launcher)

if [[ $EUID -ne 0 ]]; then
  echo "Please run with sudo: sudo bash desktop/install_linux.sh"
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
INSTALL_DIR="/opt/temperance-v2"
DATA_DIR="/var/lib/accountability/v2"
TARGET_USER="${SUDO_USER:-$(logname 2>/dev/null || echo "")}"

if [[ -z "$TARGET_USER" || "$TARGET_USER" == "root" ]]; then
  TARGET_USER="$(awk -F: '$3 >= 1000 && $3 < 60000 {print $1; exit}' /etc/passwd)"
fi
TARGET_UID="$(id -u "$TARGET_USER")"

echo "Installing Temperance v2 for user: $TARGET_USER (uid $TARGET_UID)"

# Optional OS helpers for window titles & desktop warnings
if command -v apt-get >/dev/null 2>&1; then
  apt-get update -qq || true
  apt-get install -y -qq python3-venv python3-tk xdotool libnotify-bin >/dev/null || true
fi

mkdir -p "$INSTALL_DIR/desktop/assets" "$DATA_DIR"
cp -r "$SCRIPT_DIR/"*.py "$SCRIPT_DIR/requirements.txt" "$INSTALL_DIR/desktop/"
if [[ -d "$REPO_ROOT/extension-chromium" ]]; then
  cp -r "$REPO_ROOT/extension-chromium" "$INSTALL_DIR/"
fi
if [[ -d "$REPO_ROOT/extension-firefox" ]]; then
  cp -r "$REPO_ROOT/extension-firefox" "$INSTALL_DIR/"
fi
if [[ -d "$SCRIPT_DIR/assets" ]]; then
  cp -r "$SCRIPT_DIR/assets/"* "$INSTALL_DIR/desktop/assets/"
  mkdir -p /usr/share/icons/hicolor/256x256/apps /usr/share/icons/hicolor/scalable/apps
  cp -f "$SCRIPT_DIR/assets/temperance-256.png" /usr/share/icons/hicolor/256x256/apps/temperance.png || true
  cp -f "$SCRIPT_DIR/assets/temperance.svg" /usr/share/icons/hicolor/scalable/apps/temperance.svg || true
  gtk-update-icon-cache -f -t /usr/share/icons/hicolor >/dev/null 2>&1 || true
fi
chown -R root:"$TARGET_USER" "$DATA_DIR"
chmod 775 "$DATA_DIR"

echo "Setting up Python virtual environment..."
python3 -m venv "$INSTALL_DIR/venv"
"$INSTALL_DIR/venv/bin/pip" install --quiet --upgrade pip
"$INSTALL_DIR/venv/bin/pip" install --quiet -r "$INSTALL_DIR/desktop/requirements.txt"

cat > /etc/systemd/system/temperance-v2.service <<EOF
[Unit]
Description=Temperance v2 Daily Accountability Logger
After=network-online.target graphical.target
Wants=network-online.target
StartLimitIntervalSec=0

[Service]
Type=simple
WorkingDirectory=$INSTALL_DIR
Environment=DISPLAY=:0
Environment=WAYLAND_DISPLAY=wayland-0
Environment=XDG_RUNTIME_DIR=/run/user/$TARGET_UID
Environment=XAUTHORITY=/home/$TARGET_USER/.Xauthority
Environment=DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$TARGET_UID/bus
Environment=TEMPERANCE_V2_DATA_DIR=$DATA_DIR
ExecStart=$INSTALL_DIR/venv/bin/python -m desktop.logger_daemon
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

cat > /usr/share/applications/temperance-v2.desktop <<EOF
[Desktop Entry]
Name=Temperance
Comment=Daily AI Accountability Logger & Readiness Audit
Exec=env TEMPERANCE_V2_DATA_DIR=$DATA_DIR $INSTALL_DIR/venv/bin/python -m desktop.app_ui
Icon=temperance
StartupWMClass=Temperance
Terminal=false
Type=Application
Categories=Utility;
EOF

systemctl daemon-reload
systemctl enable --now temperance-v2.service

echo ""
echo "Temperance v2 installed and running!"
echo "Next steps:"
echo "  1. Open 'Temperance v2' from your app menu (or run: TEMPERANCE_V2_DATA_DIR=$DATA_DIR $INSTALL_DIR/venv/bin/python -m desktop.app_ui)"
echo "  2. Sign in to link this device and run the optional First-Time Readiness Audit."
echo "  3. Load the passive browser extension from:"
echo "       Chromium/Brave/Edge: $REPO_ROOT/extension-chromium"
echo "       Firefox:             $REPO_ROOT/extension-firefox"
