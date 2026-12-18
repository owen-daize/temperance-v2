import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { SiteHeader, SiteFooter } from "@/components/SiteChrome";

export const dynamic = "force-dynamic";

const FAQS = [
  {
    q: "How is Temperance different from regular website blockers or screenshot monitors?",
    a: "Traditional blockers rely on strict word lists that interrupt normal work, trigger false alarms, and tempt people to look for workarounds. Screenshot monitors take and upload pictures of your screen. Temperance is simpler and calmer: it runs quietly on your computer and phone during the day, then reviews the whole day in context each evening so you and your partner get one clear, honest summary.",
  },
  {
    q: "Does my partner see a play-by-play of everything I did on a clean day?",
    a: "No. Temperance is built to respect your everyday privacy. When a day has nothing concerning, your partner only receives a brief, broad summary — never a detailed story of your personal searches, work, or routine. Specific details are shared only when there is something your partner genuinely needs to know.",
  },
  {
    q: "Does Temperance ever save or upload screenshots of my screen?",
    a: "Never. When Temperance reads on-screen text inside apps like games, chat apps, or streaming players (so it knows what show or page is open, not just the app name), it reads the text right on your device, immediately discards the image, and only saves a short text summary.",
  },
  {
    q: "Can it tell the difference between normal browsing (health searches, news, scrolling past something) and explicit content?",
    a: "Yes — that's the whole point. Because Temperance looks at the full context of your day (what you searched, how long you stayed, and what came before and after), even Strict mode allows medical or hygiene searches, and Moderate allows normal news and mild movie references while always flagging explicit content. It also recognizes healthy cleanup actions (like unsubscribing or deleting old files) and quick 1–5 second social-media scroll-pasts.",
  },
  {
    q: "What happens if I'm offline or have a really busy day?",
    a: "Temperance keeps working even without Wi-Fi or cell service. Your device saves activity locally (even across restarts) and uploads it automatically once you're back online — catching up on missed offline time from up to 14 days back. Busy days are automatically reviewed in multiple parts so nothing gets cut off, and reports follow your local timezone. After a day is reviewed, the raw activity log is deleted automatically within 48 hours.",
  },
  {
    q: "Can I exclude my password manager, banking app, or private work tools?",
    a: "Yes. You can exclude any app from the Temperance app on your computer, your Android phone, or the Web Dashboard (Devices & Audits → Exempt Apps). Excluded apps aren't read or logged. To keep everything honest, your partner gets notified whenever an app is added or removed from the list.",
  },
  {
    q: "Can two friends be accountability partners for each other?",
    a: "Yes! Two-way partnerships work seamlessly. Even if you already have a partner, you can offer to be someone else's partner too under Partner & Notifications, and switch between Personal View and Partner View anytime.",
  },
  {
    q: "What happens if Temperance is turned off, closed, or an unmonitored browser is opened?",
    a: "Temperance is voluntary — you can pause logging anytime, and your partner is alerted right away (even if you're offline at the time, the alert sends the moment you reconnect). On computers and Android phones, Temperance starts automatically with your device, restarts itself if force-closed, blocks or flags private/incognito bypass windows, watches for newly installed bypass apps, and gives a 30-second warning before closing an unmonitored desktop browser. Switching accounts, removing a device, or changing key settings also notifies your partner.",
  },
  {
    q: "Can the people running Temperance read my reports or sent emails?",
    a: "No. Every outgoing report and alert email is automatically and permanently deleted from our sending email account right after delivery (including Sent Mail, All Mail, and Trash), so no copies sit in our inbox. On the site itself, administrators can only see basic system health numbers — never your browsing activity, reports, or notes.",
  },
  {
    q: "Can I track habits other than adult content (like gambling or doomscrolling)?",
    a: "Yes. Under AI Policy & Memory → Advanced Customization, you can turn on optional check-ins for Gambling, Substances & Alcohol, Piracy, Compulsive Shopping, Doomscrolling, and Extreme Violence — or write your own custom reminders in plain English.",
  },
  {
    q: "Do I need to set up an AI account or API key?",
    a: "No! Temperance works automatically right after you sign up. If you're a technical user who prefers to connect your own AI provider (Gemini, Claude, OpenAI, Grok, DeepSeek, Mistral, OpenRouter, Groq, or another public HTTPS provider), that option is tucked away under Advanced Customization.",
  },
  {
    q: "Is Temperance open-source? Can technical users host their own copy?",
    a: "Yes. Temperance is 100% open-source on GitHub (MIT license). Anyone can inspect the code or follow our self-hosting guide to run their own private instance.",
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
