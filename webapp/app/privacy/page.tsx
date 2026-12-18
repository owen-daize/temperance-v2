import { getCurrentUser } from "@/lib/auth";
import { SiteHeader, SiteFooter } from "@/components/SiteChrome";

export const dynamic = "force-dynamic";

export default async function PrivacyPage() {
  const user = await getCurrentUser();

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "var(--bg)" }}>
      <SiteHeader isLoggedIn={Boolean(user)} />

      <main style={{ flex: 1, maxWidth: 820, width: "100%", margin: "0 auto", padding: "48px 24px 72px" }}>
        <div style={{ fontSize: "0.82em", letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--gold)", marginBottom: 8 }}>
          Transparency &amp; Data Protection
        </div>
        <h1 style={{ margin: "0 0 10px", fontSize: "2.2em", fontWeight: 400 }}>
          Privacy &amp; Data Retention Policy
        </h1>
        <p style={{ color: "var(--text-muted)", marginBottom: 32 }}>
          Last updated: December 2026 &middot; Plain-English summary of what Temperance collects,
          how it is protected, and how quickly raw logs are deleted.
        </p>

        <Section title="1. What Activity Data Is Logged">
          When you install and link a Temperance logger on a device you own, it collects compact
          activity metadata needed for your daily review: visited domains/titles, search queries,
          active desktop/mobile app sessions, short on-device OCR text snippets (across all connected
          monitors on desktop, including Wayland, and on Android 11+), and integrity events (e.g.,
          logging paused, unlogged browser guard, Android <code>FLAG_SECURE</code>/Incognito browser
          detection, and app install changes). Sensitive domains (major banks and password managers)
          and exact per-platform apps you add to <strong>Exempt Apps</strong> skip snippet/title
          capture automatically.
        </Section>

        <Section title="2. Zero Screenshots Saved or Uploaded">
          Temperance never saves screenshots to disk and never uploads screen images to any server.
          In-app visibility uses offline on-device OCR (RapidOCR on desktop, ML Kit on Android) strictly
          in memory; the raw frame is discarded immediately after extracting short text.
        </Section>

        <Section title="3. Offline Buffering, PII Redaction &amp; Automatic Raw Log Purge">
          While a device is offline (Wi-Fi or cellular off), Temperance buffers activity locally
          (SQLite on desktop; up to 5,000 deduplicated events on Android) and deletes local records
          immediately once uploaded. When connectivity returns, delayed offline events from up to{" "}
          <strong>14 days</strong> back are automatically swept into your next daily review.
          <br />
          <br />
          Before logs ever reach an AI provider, Temperance runs automatic{" "}
          <strong>on-device &amp; server-side PII scrubbing</strong> (redacting emails, phone
          numbers, payment cards, SSNs, street addresses, API tokens, and any custom personal terms
          you configure). Stored titles, URLs, snippets, metadata, and optional BYOK API keys are
          encrypted at rest with <strong>AES-256-GCM</strong>. Raw activity events are automatically
          purged within <strong>24&ndash;48 hours after review</strong> (and any orphaned unreviewed
          events after 14 days) &mdash; only your distilled daily summary reports (viewable in{" "}
          <strong>Recent Days</strong>), partner notes, and AI memory rules remain stored.
        </Section>

        <Section title="4. AI Processing, Clean-Day Privacy &amp; Complete Reviews">
          Once per day in your configured local timezone (DST-aware) — or when you click Run Review
          Now — a compact PII-redacted text digest of your activity is sent to your chosen AI
          provider (Managed Gemini by default, or the BYOK provider you explicitly configure) solely
          to generate your structured daily report. Heavy activity days are automatically split into
          parallel AI review parts and merged so complete reports are never truncated.
          <br />
          <br />
          <strong>Clean-Day Privacy:</strong> On days with no concerning searches, sites, or
          integrity issues, Temperance generates only a brief, broad high-level summary — never an
          in-depth personal story of your day. The reviewer weighs dwell time, clicks, searches, and
          user intent (distinguishing brief social scroll-past or healthy cleanup/unsubscription
          actions from intentional engagement). We do not sell, rent, or share your data with
          advertisers or data brokers.
        </Section>

        <Section title="5. Who Can See Your Data &amp; Auto-Purged Sent Mail">
          Only <strong>you</strong> and the <strong>accountability partner(s)</strong> you explicitly
          link can view your daily reports, device readiness audits, and active app exemptions.
          System administrators have <strong>zero-content access</strong> — the slim admin operations
          console shows only aggregate pipeline health counts, never user logs, reports, or notes.
          Furthermore, all outgoing report and alert emails are automatically and permanently purged
          from the sender&apos;s Sent Mail, All Mail, and Trash folders immediately after delivery so
          the sending email account retains zero copies of anyone&apos;s reports.
        </Section>

        <Section title="6. Account & Data Deletion">
          You can stop logging anytime from the desktop app, Android app, or Dashboard (which alerts
          your partner). You can permanently delete your account and associated records anytime from{" "}
          <strong>Dashboard &rarr; Partner &amp; Notifications &rarr; Account &amp; Security</strong>.
        </Section>
      </main>

      <SiteFooter />
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section
      style={{
        background: "var(--bg-card)",
        border: "1px solid var(--border)",
        borderRadius: 12,
        padding: "20px 22px",
        marginBottom: 16,
      }}
    >
      <h2 style={{ margin: "0 0 8px", fontSize: "1.18em", fontWeight: 600 }}>{title}</h2>
      <p style={{ margin: 0, color: "var(--text-muted)", lineHeight: 1.68 }}>{children}</p>
    </section>
  );
}
