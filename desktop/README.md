# Temperance v2 — Slim Desktop Logger (Linux & Windows)

Replaces the legacy v1 active blocker (~23,000 lines) with a lightweight, unified cross-platform passive logger (~900 lines).

## Architecture
- `store.py` — Minimal SQLite event buffer (deletes rows immediately after syncing to `/api/v2/ingest`).
- `logger_daemon.py` — Unified Linux/Windows background service:
  - Coalesced active-window/app session logging (zero real-time AI calls).
  - Local HTTP receiver (`127.0.0.1:8080`) for the passive Chromium & Firefox extensions (`/v2/event`, `/v2/heartbeat`, `/v2/status`).
  - **Unlogged Browser Guard:** Warns with a 30-second grace period if a browser runs without the extension heartbeat, closes it if still unlogged, and records an integrity event.
  - Passive terminal history & package-install watcher for the daily circumvention review.
  - Unclean-kill detection → immediate partner tamper alert via `/api/v2/logging-state`.
  - 5-minute batch sync to `POST /api/v2/ingest`.
- `audit_scanner.py` — First-time read-only device readiness scan (dual-boot/EFI, VMs/WSL/Docker, installed browsers, VPN/proxy/torrent tools, OS accounts) uploaded to `POST /api/v2/audit`.
- `app_ui.py` — Single minimal cross-platform status/setup UI (link device, sync now, run readiness audit, open web dashboard, voluntarily End/Resume Logging).

## Quick Start (Dev / Local Testing)

```bash
# 1. Start the logger daemon
python3 -m desktop.logger_daemon

# 2. Open the minimal desktop UI (link account, run onboarding audit, or open dashboard)
python3 -m desktop.app_ui

# 3. Load passive browser extension (v2.0.0)
#    Chromium/Brave/Edge: chrome://extensions -> Load unpacked -> ./extension-chromium
#    Firefox: about:debugging -> Load Temporary Add-on -> ./extension-chromium-firefox/manifest.json
```
