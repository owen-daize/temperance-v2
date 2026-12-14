# Temperance Android

Android port of the Temperance Christian content accountability system.
Carries over every user-facing feature from the Linux/Windows desktop app,
adapted to Android's permission model.

## Architecture

Same stack shape as desktop, with platform-appropriate substitutions:

| Desktop (Python)              | Android (Kotlin)                       |
|-------------------------------|----------------------------------------|
| `daemon.py`                   | `TemperanceMonitorService` (foreground) |
| Browser extension / DOM scrape | `TemperanceAccessibilityService`        |
| `block_overlay.py`            | `BlockOverlayManager` (SYSTEM_ALERT_WINDOW) |
| `challenge_system.py`         | `challenges/ChallengeActivity`         |
| `app_monitor.py`              | `service/AppUsageTracker` + UsageStatsManager |
| `web_sync.py` / `approval.py` | `data/WebSyncClient`                   |
| `ai_provider.py`              | `ai/AIProvider`                        |
| `database.py` (SQLite)        | `data/TemperanceDatabase` (Room)       |
| `config.py`                   | `data/ConfigRepository` (SharedPrefs)  |
| systemd hardening             | `TemperanceDeviceAdminReceiver`        |

### What we deliberately did *not* port

- **DNS-based blocking.** Desktop drifted toward AI-based classification;
  Android starts there. The AccessibilityService reads visible text in
  every app and sends it to the same LLM classifier. No VPN, no DNS
  hijacking.
- **Browser extensions.** The AccessibilityService already gets the same
  signal (visible text + URL bar contents) for every browser, not just the
  few we shipped extensions for.

## Build

    cd android
    ./gradlew assembleRelease

Requires Android Studio / Gradle 8.5+, JDK 17, Android SDK 35.

## Install-time setup

1. Grant SYSTEM_ALERT_WINDOW (Settings → Apps → Special app access → Display over other apps)
2. Enable Temperance in Settings → Accessibility
3. Grant Usage access (Settings → Apps → Special app access → Usage access)
4. Activate Temperance device admin (Settings → Security → Device admin apps)
5. Enter your AI provider API key + partner email in the Setup tab.

The Setup tab walks the user through all five with grant buttons and
live status badges.

## Install regulation

Three tiers:

- **Default:** `PackageEventReceiver` logs every install/uninstall and
  notifies the partner on install (if partner mode is active). Cannot
  hard-block because Android fires the broadcast *after* install.
- **Device admin:** Prevents uninstall of Temperance itself without
  going through `TemperanceDeviceAdminReceiver.onDisableRequested`.
- **Device owner (optional):** `adb shell dpm set-device-owner com.temperance.app/.receivers.TemperanceDeviceAdminReceiver`
  grants `DISALLOW_INSTALL_APPS`. Hard-blocks both sideloading and Play
  Store installs. Requires a factory-reset device.

## Four accountability levels

Same as desktop:

    unsafe < locked < moderate < strict

- **unsafe:** monitor is a no-op (opted out)
- **locked:** challenges gate settings changes; no partner
- **moderate / strict:** content flagged → block overlay → partner alert
- **locked + moderate/strict:** challenges can be layered on top of
  partner mode as self-imposed extra friction

## AI provider

Anthropic Claude Haiku (default) or OpenAI. API key stored locally in
SharedPreferences; never sent to the Temperance webapp. The webapp only
ever receives event metadata (timestamp, package, AI's summary), never
the full text that was classified.
