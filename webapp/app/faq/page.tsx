import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { SiteHeader, SiteFooter } from "@/components/SiteChrome";

export const dynamic = "force-dynamic";

const FAQS = [
  {
    q: "How is Temperance different from traditional content blockers or screenshot monitors?",
    a: "Traditional blockers rely on brittle keyword lists and constant real-time popups that interrupt normal work and encourage people to hunt for workarounds. Screenshot monitors rely on noisy local nudity detectors and upload sensitive screen images. Temperance takes a calmer, smarter approach: it quietly logs activity across Linux, Windows, and Android throughout the day, then runs one high-reasoning daily AI review in context so you and your partner receive an honest, nuanced summary.",
  },
  {
    q: "Are screenshots ever saved to disk or uploaded to your servers?",
    a: "Never. When Temperance extracts text inside apps like Steam, Discord, or mobile streaming players (to see what show or game is open rather than just the app name), it captures the frame strictly in device RAM, runs offline OCR on-device (RapidOCR on desktop, ML Kit on Android), immediately discards the image, and syncs only a short text snippet.",
  },
  {
    q: "Do I need an AI API key to use Temperance?",
    a: "No! Temperance works immediately out of the box using Managed Gemini AI by default. If you are a power user who wants to run on your own API key (Gemini, Claude, OpenAI, Grok, DeepSeek, Mistral, OpenRouter, Groq, Together, Fireworks, or any public HTTPS OpenAI-compatible endpoint), you can optionally switch to BYOK under Advanced Customization in AI Policy & Memory.",
  },
  {
    q: "Does my partner see an in-depth story of everything I did on a clean day?",
    a: "No. Temperance respects everyday privacy: when a day has no concerning searches, sites, or integrity issues, the daily report provides only a brief, broad high-level summary (e.g., general work, browsing, or media) instead of narrating your personal routine. Specific details are surfaced only when there is something your partner genuinely needs to know.",
  },
  {
    q: "Can the system operator or sending email account read anyone's reports?",
    a: "No. First, the admin operations console has zero-content access — it displays only aggregate pipeline health counts, never logs, reports, or notes. Second, every outgoing report and alert email is automatically and permanently purged from the sender's Sent Mail, All Mail, and Trash folders immediately after delivery so the sending mailbox retains zero copies.",
  },
  {
    q: "Can the AI tell the difference between medical/hygiene searches, news, cleanup actions, scroll-past, and explicit content?",
    a: "Yes — that is the core design goal. Because the daily review sees full context (searches, domains, dwell times, and surrounding sessions), even Strict mode allows clinical health or intimate hygiene lookups, and Moderate allows legitimate news/court reports and mild movie innuendo while always flagging explicit nudity. The AI also distinguishes healthy recovery actions (like deleting old files or cancelling a subscription) and fleeting 1–5 second social feed scroll-pasts from clicking, searching, or lingering on explicit content.",
  },
  {
    q: "What happens if Wi-Fi is off, on a very busy day, or across timezones?",
    a: "Logging continues uninterrupted while offline: desktop stores pending events and alerts in WAL-mode SQLite, and Android persists up to 5,000 deduplicated events on disk across reboots. When connectivity returns, delayed offline events from up to 14 days back are automatically swept into your next review (unreviewed offline events are protected from the 48-hour reviewed-log purge). Reviews follow your exact local timezone (DST-aware), and high-volume days are automatically split into parallel AI review parts and merged so complete reports are never truncated.",
  },
  {
    q: "Can I monitor habits other than adult content (like gambling or doomscrolling)?",
    a: "Yes. Under AI Policy & Memory → Advanced Customization, you can toggle additional categories including Gambling & Sports Betting, Substances & Alcohol, Piracy, Compulsive Shopping / Speculative Trading, Compulsive Doomscrolling, and Extreme Violence — plus write custom watch-out prompts for personal struggle areas.",
  },
  {
    q: "Can I exempt my password manager, banking app, or private work tools?",
    a: "Yes. You can exempt any app or program from the Temperance desktop app, Android app, or Web Dashboard (Devices & Audits → Exempt Apps). Exemptions use exact per-platform app matching and skip window title capture and on-device OCR. For transparency, every added or removed exemption immediately alerts your accountability partner, and exempting a web browser or VPN is clearly highlighted as a risk.",
  },
  {
    q: "Can two friends be accountability partners for each other?",
    a: "Yes! Mutual (bidirectional) partnerships are supported. Even if you already have your own accountability partner, you can offer to become someone else's partner from Partner & Notifications → Become Someone Else's Partner, and switch between Personal View and Partner View anytime.",
  },
  {
    q: "What happens if logging is stopped, killed, tampered with, or an unlogged browser is opened?",
    a: "Temperance is voluntary — you can click End Logging anytime, and your partner receives an immediate Push and/or Email alert (queued offline if disconnected). Background services auto-start and auto-restart across Linux (systemd), Windows (Task Scheduler + Run key + windowless watchdog), and Android (WorkManager watchdog + Accessibility auto-recovery). Desktop 1-click browser setup enforces Incognito/Guest/Tor blocking policies alongside a 30-second unlogged browser guard; Android monitors app installs dynamically, flags Incognito/FLAG_SECURE browser screens, and alerts via Device Admin if uninstall protection is disabled. Switching accounts, removing a device, or changing AI/policy settings also notifies your partner.",
  },
  {
    q: "Can I inspect the code or self-host Temperance myself?",
    a: "Yes. Temperance v2 is 100% open-source under the MIT license. Anyone can review the code or deploy their own private instance on Vercel + Turso following SELF_HOSTING.md on GitHub.",
  },
];

export default async function FaqPage() {
  const user = await getCurrentUser();

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "var(--bg)" }}>
      <SiteHeader isLoggedIn={Boolean(user)} />

      <main style={{ flex: 1, maxWidth: 860, width: "100%", margin: "0 auto", padding: "48px 24px 72px" }}>
        <div style={{ textAlign: "center", marginBottom: 40 }}>
          <div style={{ fontSize: "0.82em", letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--gold)", marginBottom: 8 }}>
            Questions &amp; Answers
          </div>
          <h1 style={{ margin: "0 0 12px", fontSize: "2.2em", fontWeight: 400 }}>
            Frequently Asked Questions
          </h1>
          <p style={{ color: "var(--text-muted)", fontSize: "1.05em", maxWidth: 580, margin: "0 auto" }}>
            Everything you and your accountability partner should know about how Temperance works.
          </p>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {FAQS.map((item, idx) => (
            <div
              key={idx}
              style={{
                background: "var(--bg-card)",
                border: "1px solid var(--border)",
                borderRadius: 12,
                padding: "20px 22px",
                boxShadow: "0 2px 10px var(--shadow)",
              }}
            >
              <h2 style={{ margin: "0 0 8px", fontSize: "1.18em", fontWeight: 600 }}>{item.q}</h2>
              <p style={{ margin: 0, color: "var(--text-muted)", lineHeight: 1.65 }}>{item.a}</p>
            </div>
          ))}
        </div>

        <div style={{ textAlign: "center", marginTop: 40 }}>
          <Link
            href={user ? "/dashboard" : "/login?mode=register"}
            style={{
              display: "inline-block",
              padding: "12px 26px",
              borderRadius: 8,
              background: "var(--gold)",
              color: "#12182b",
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            {user ? "Go to Dashboard →" : "Get Started Free →"}
          </Link>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
