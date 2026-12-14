# Self-Hosting & Building on Temperance v2

Temperance v2 is designed as a clean, open, forkable accountability bridge:

```
Desktop / Mobile Loggers  ──►  Webapp (Next.js + Turso)  ──►  Daily High-Reasoning AI  ──►  User + Partner Alerts
```

Anyone — an individual, family, church, or developer building their own accountability tool — can deploy their own private instance in ~10 minutes with zero recurring infrastructure cost (Vercel Hobby + Turso Free + Bring-Your-Own-Key AI).

---

## 1. Deploy the Webapp (Vercel + Turso)

1. **Fork this repository** on GitHub.
2. **Create a free Turso database** at [turso.tech](https://turso.tech) and copy `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. (All tables auto-migrate on first request via `webapp/lib/db.ts`.)
3. **Import your fork into Vercel**, setting the **Root Directory** to `webapp`.
4. **Configure Environment Variables** using `webapp/.env.example`:
   - `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`
   - `ENCRYPTION_KEY` (`openssl rand -hex 32`)
   - `JWT_SECRET` (`openssl rand -base64 48`)
   - `CRON_SECRET` (`openssl rand -hex 24`)
   - `NEXT_PUBLIC_APP_URL` (your Vercel URL)
   - *(Optional)* `SMTP_EMAIL` + `SMTP_PASSWORD` for email reports & alerts
   - *(Optional)* `VAPID_PUBLIC_KEY` + `VAPID_PRIVATE_KEY` (`npx web-push generate-vapid-keys`) for browser push notifications
   - *(Optional)* `AI_PROVIDER_KEY` if you want to offer a server-managed Gemini tier (users can always bring their own Gemini, Claude, or OpenAI key for free in the dashboard)
5. **Deploy.** Vercel automatically activates the daily review cron (`/api/v2/reports/cron`) and 48-hour raw-log privacy purge (`/api/cleanup`) defined in `webapp/vercel.json`.

---

## 2. Point the Desktop & Mobile Loggers at Your Instance

### Desktop (Linux & Windows)
1. Install Python dependencies (`requests`, plus `psutil` on Windows; `xdotool` + `libnotify-bin` on Linux).
2. Set your server URL (optional; defaults to `https://temperance-app.vercel.app`) when linking, or store `web_api_url` in `desktop/store.py`.
3. Start the daemon and minimal status UI:
   ```bash
   python3 -m desktop.logger_daemon
   python3 -m desktop.app_ui
   ```
4. Load the passive browser extension from `extension/` (Chromium/Brave/Edge) or `extension-firefox/` (Firefox).

### Android (`temperance-android`)
1. Point `BASE_URL` in `app/src/main/java/com/temperance/app/data/WebSyncClient.kt` to your deployed URL.
2. For signed release builds, set environment variables (`TEMPERANCE_STORE_FILE`, `TEMPERANCE_STORE_PASSWORD`, `TEMPERANCE_KEY_ALIAS`, `TEMPERANCE_KEY_PASSWORD`) instead of hardcoding keystore passwords.
3. Build with `./gradlew :app:assembleDebug` (or `assembleRelease`).

---

## 3. Customizing the AI Review Engine

All daily review logic, strictness rubrics (`strict` / `moderate` / `loose`), 3-tier flagging output (`high_confidence_flags`, `review_recommended`, `circumvention_notices`), and multi-provider routing live in one file:

- `webapp/lib/ai-review.ts`

You can customize the rubrics, add additional AI providers, or integrate your own notification channels in `webapp/lib/notify.ts` without touching the desktop or mobile loggers.

---

## 4. Privacy & Security Model

- Sensitive fields (`title`, `url`, `snippet`, `summary`, `report_json`, BYOK API keys, custom rules) are encrypted at rest with **AES-256-GCM** (`webapp/lib/crypto.ts`).
- Raw daily `activity_events` are automatically purged after the daily report is generated (max 48h retention).
- Mobile ML Kit OCR runs 100% on-device; screenshots are immediately recycled in memory and never saved or uploaded.
- The `/admin` console exposes only aggregate pipeline health and Managed-plan toggles — never user activity or reports.
