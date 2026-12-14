# Temperance v2

Open-source, privacy-first **daily AI accountability** for Linux, Windows, and Android.

Instead of brittle real-time active blocking with constant low-tier AI calls, Temperance v2 quietly logs activity throughout the day and runs **one high-reasoning AI review per day** across all of your devices — delivering a calm, nuanced report to both you and your accountability partner.

## Why This Model?

- **Long-term consequence building:** Rather than only avoiding content because of an immediate wall, daily transparent review develops internalized self-control.
- **High-reasoning nuance at tiny cost:** A single daily reasoning call sees the *entire day in context* — distinguishing a clinical/hygiene lookup, a news/crime article, a movie with mild innuendo, and genuine explicit content for pennies per day.
- **Three distinct report tiers:**
  1. **High-Confidence Flags** — strong evidence of explicit content or clear policy breach.
  2. **Worth Discussing (Gray Area)** — borderline media or patterns with a neutral conversation starter for your partner.
  3. **Integrity & Potential Circumvention** — tools or system changes (VMs, dual-boot, VPNs, unlogged browsers, service stops) that may have a legitimate use case but could also bypass logging.
- **Partner-to-AI Memory ("Teach AI"):** When a partner reviews a flagged or circumvention item with the user and confirms a legitimate use case, one click adds it to the AI's persistent context so future daily reviews don't repeatedly nag about vetted work tools or exceptions.
- **Free BYOK or Managed AI:** Free forever by bringing your own API key (Gemini, Anthropic Claude, or OpenAI), with optional server-managed Gemini fallback.
- **Privacy by design:** Sensitive fields are encrypted at rest (AES-256-GCM), raw daily logs auto-purge after 24–48 hours, mobile OCR runs 100% on-device with zero uploaded screenshots, and the slim `/admin` console exposes zero user content.

## Repository Layout

| Directory | Purpose |
|---|---|
| `webapp/` | Next.js + Turso backend, dual-tier daily AI review engine (`lib/ai-review.ts`), Email + Web Push dispatcher (`lib/notify.ts`), and User/Partner dashboard |
| `desktop/` | Unified Linux & Windows passive logger daemon, **on-device in-app OCR** (sees inside Steam, Discord, media/streaming apps, PDFs, VMs with zero uploaded images), 30s-grace unlogged browser guard, onboarding readiness scanner, one-command installers, and minimal status UI |
| `extension-chromium/` | Lightweight v2.0.0 passive browser logger for Chrome, Brave, Edge, Vivaldi, Opera |
| `extension-firefox/` | Lightweight v2.0.0 passive browser logger for Firefox |
| `android/` | Android Kotlin/Compose passive logger using AccessibilityService + on-device ML Kit OCR + mobile readiness scanner |

## Self-Hosting & Forking

Anyone can fork this repository and deploy their own private Temperance bridge in ~10 minutes on Vercel + Turso. See **[SELF_HOSTING.md](SELF_HOSTING.md)** for full instructions and **[webapp/.env.example](webapp/.env.example)** for configuration.

## License

Licensed under the [MIT License](LICENSE).
