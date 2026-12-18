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

        <Section title="1. What Activity Is Collected">
          When you install and sign in on a device you own, Temperance collects a lightweight
          summary of your day: visited websites and page titles, search queries, which apps you
          used, short on-screen text snippets inside media or desktop apps, and safety notices (such
          as if logging was paused, a private browser window was opened, or a new app was
          installed). Banking sites, password managers, and any apps you add to{" "}
          <strong>Exempt Apps</strong> are skipped automatically.
        </Section>

        <Section title="2. No Screenshots Saved or Uploaded">
          Temperance never saves pictures of your screen to your device and never uploads screen
          images to any server. Any on-screen text reading happens privately right on your device,
          and the image is discarded immediately after reading the text.
        </Section>

        <Section title="3. Offline Catch-Up, Personal Info Removal &amp; 48-Hour Log Deletion">
          If your computer or phone is offline, Temperance saves activity locally until you
          reconnect, then clears the local copy once uploaded. Delayed offline activity from up to{" "}
          <strong>14 days</strong> back is automatically included in your next daily review.
          <br />
          <br />
          Before your daily summary is created, Temperance automatically removes sensitive personal
          details (such as emails, phone numbers, payment cards, Social Security numbers, street
          addresses, and any custom private words you add). Stored activity data is encrypted at
          rest and automatically deleted within <strong>48 hours after review</strong> (unreviewed
          offline activity is cleared after 14 days). Only your daily summary reports, partner
          notes, and saved preferences remain on your Dashboard.
        </Section>

        <Section title="4. Daily Reviews &amp; Clean-Day Privacy">
          Once a day in your local timezone (or whenever you tap Run Today&apos;s Review Now), a
          cleaned-up text summary of your day is reviewed by AI to generate your daily report. Heavy
          days are split and reviewed in parts so nothing is cut off.
          <br />
          <br />
          <strong>Clean-Day Privacy:</strong> On days with no concerning activity, Temperance keeps
          the report brief and broad — never an invasive personal story of everything you did. It
          also looks at context and time spent, distinguishing quick social scroll-pasts or healthy
          cleanup actions from intentional viewing. We never sell, rent, or share your data with
          advertisers or third parties.
        </Section>

        <Section title="5. Who Can See Your Reports &amp; Auto-Deleted Sent Mail">
          Only <strong>you</strong> and the <strong>accountability partner(s)</strong> you choose
          can view your daily reports, device checks, and exempt apps. Site administrators cannot
          read user browsing logs, reports, or notes — the operator view only shows basic system
          health counts. In addition, outgoing report and alert emails are automatically and
          permanently deleted from our sending email account (Sent Mail, All Mail, and Trash) right
          after delivery so zero copies remain in our mailbox.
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
