# Temperance v2 — Slim Desktop Logger (Linux & Windows)

Unified cross-platform daily accountability logger (~1,000 lines total vs. ~23,000 in v1).

## What It Captures
- **Web Browsers** (via `extension-chromium/` or `extension-firefox/`): sanitized URL, page title, search queries, dwell time, and compact page excerpt (skipping banking/password managers).
- **Inside Non-Browser Apps** (`screen_ocr.py`): on-device, in-memory OCR (`mss` + `rapidocr-onnxruntime`, with `pytesseract` fallback) runs every ~30s while content-capable apps like **Steam, Discord, Telegram, VLC/mpv, Stremio, Netflix/streaming apps, PDF/image viewers, and VMs** are focused — so the daily AI sees *what* you viewed inside Steam or media players, without ever saving or uploading screenshots.
- **Anti-Circumvention:**
  - Hardened auto-restarting service (`systemd` on Linux, Task Scheduler on Windows).
  - Unlogged browser guard (30-second warning grace period → closes unlogged browser → logs integrity event).
  - Passive terminal history & package-install watcher for the daily circumvention review.
  - Unclean-kill detection & voluntary End Logging button both alert your partner immediately.
- **First-Time Readiness Audit** (`audit_scanner.py`): Read-only scan of dual-boot/EFI/disk entries, VMs/WSL/Docker, installed browsers, VPN/proxy/torrent tools, and OS accounts.

## One-Command Install

### Linux (Debian/Ubuntu/Mint/Pop!_OS/etc.)
```bash
sudo bash desktop/install_linux.sh
```
Uninstall (notifies partner before removing):
```bash
sudo bash desktop/uninstall_linux.sh
```

### Windows (Run as Administrator)
Double-click or run from an elevated Command Prompt:
```bat
desktop\install_windows.bat
```
Uninstall (notifies partner before removing):
```bat
desktop\uninstall_windows.bat
```

## Manual / Dev Run
```bash
pip install -r desktop/requirements.txt
python3 -m desktop.logger_daemon
python3 -m desktop.app_ui
```
