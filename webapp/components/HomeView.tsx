import Link from "next/link";
import { TemperanceLogo } from "@/components/TemperanceLogo";
import { StrictnessComparison } from "@/components/StrictnessComparison";
import { SiteHeader, SiteFooter } from "@/components/SiteChrome";

export function HomeView({ isLoggedIn }: { isLoggedIn: boolean }) {
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <SiteHeader isLoggedIn={isLoggedIn} />

      {/* ── Hero ────────────────────────────────────────────── */}
      <section
        style={{
          minHeight: "82vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "var(--hero-bg)",
          color: "var(--hero-text)",
          textAlign: "center",
          padding: "88px 24px 72px",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(ellipse at 50% 30%, rgba(201,168,76,0.10) 0%, transparent 70%)",
            pointerEvents: "none",
          }}
        />
        <div style={{ position: "relative", zIndex: 1, maxWidth: 760 }}>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 20 }}>
            <TemperanceLogo size={68} />
          </div>
          <h1
            style={{
              fontSize: "clamp(2.3em, 5vw, 3.6em)",
              margin: "0 0 18px",
              lineHeight: 1.15,
              fontWeight: 400,
              color: "var(--hero-text)",
            }}
          >
            Real accountability,<br />without the false alarms.
          </h1>
          <p
            style={{
              fontSize: "clamp(1em, 2vw, 1.18em)",
              color: "var(--hero-muted)",
              maxWidth: 600,
              margin: "0 auto 36px",
              lineHeight: 1.7,
            }}
          >
            Temperance quietly logs activity across Linux, Windows, and Android, then runs a single
            high-reasoning daily AI review &mdash; giving you and your accountability partner a calm,
            nuanced daily report that builds lasting self-control.
          </p>
          <div style={{ display: "flex", gap: 14, justifyContent: "center", flexWrap: "wrap" }}>
            {isLoggedIn ? (
              <Link href="/dashboard" style={primaryBtn}>
                Go to Your Dashboard &rarr;
              </Link>
            ) : (
              <Link href="/login?mode=register" style={primaryBtn}>
                Get Started Free
              </Link>
            )}
            <Link href="/download" style={secondaryBtn}>
              Download Loggers
            </Link>
          </div>
          <p style={{ marginTop: 16, fontSize: "0.9em", color: "var(--hero-subtle)" }}>
            Works out of the box with Managed Gemini AI &mdash; zero API setup required (optional BYOK in Advanced).
          </p>
        </div>

        <div
          style={{
            marginTop: 56,
            textAlign: "center",
            color: "var(--hero-subtle)",
            fontSize: "0.9em",
            maxWidth: 520,
            position: "relative",
            zIndex: 1,
          }}
        >
          <em>&ldquo;I made a covenant with my eyes not to look lustfully at a young woman.&rdquo;</em>
          <br />
          <span style={{ fontSize: "0.85em" }}>&mdash; Job 31:1</span>
        </div>
      </section>

      {/* ── Quick-Start Onboarding Steps ───────────────────── */}
      <section
        id="how-it-works"
        className="section-padding"
        style={{ padding: "84px 24px 48px", maxWidth: 1080, margin: "0 auto", width: "100%" }}
      >
        <div style={{ textAlign: "center", fontSize: "0.82em", letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--gold)", marginBottom: 8 }}>
          Simple 5-Minute Setup
        </div>
        <h2 style={{ textAlign: "center", fontSize: "2.15em", margin: "0 0 12px", fontWeight: 400 }}>
          How to Get Started
        </h2>
        <p style={{ textAlign: "center", color: "var(--text-muted)", maxWidth: 620, margin: "0 auto 42px", fontSize: "1.05em", lineHeight: 1.65 }}>
          No technical setup or API keys required. Start with smart defaults and customize only if you want to.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 18 }}>
          {[
            {
              step: "Step 1",
              title: "Create Your Account",
              body: "Sign up in 30 seconds. Managed Gemini AI and Moderate review standards are pre-configured automatically.",
            },
            {
              step: "Step 2",
              title: "Connect a Partner",
              body: "Invite someone you trust — or offer to be their partner too. Mutual two-way partnerships work seamlessly.",
            },
            {
              step: "Step 3",
              title: "Install the Logger",
              body: "Install the lightweight Linux, Windows, or Android logger, sign in once, and run the optional First-Time Readiness Audit.",
            },
            {
              step: "Step 4",
              title: "One Calm Daily Report",
              body: "Each evening, Temperance reviews the full day in context and delivers a shared report via Email and/or Push.",
            },
          ].map((s) => (
            <div
              key={s.step}
              style={{
                background: "var(--bg-card)",
                border: "1px solid var(--border)",
                borderRadius: 12,
                padding: "22px 20px",
                boxShadow: "0 2px 12px var(--shadow)",
              }}
            >
              <div style={{ fontSize: "0.8em", fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--gold)", marginBottom: 6 }}>
                {s.step}
              </div>
              <h3 style={{ margin: "0 0 8px", fontSize: "1.18em", fontWeight: 600 }}>{s.title}</h3>
              <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.94em", lineHeight: 1.55 }}>{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Strictness Guide & Sample Log Comparison ───────── */}
      <section
        id="strictness"
        style={{ padding: "24px 24px 56px", maxWidth: 1080, margin: "0 auto", width: "100%" }}
      >
        <div
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border)",
            borderRadius: 14,
            padding: "28px 24px",
            boxShadow: "0 2px 14px var(--shadow)",
          }}
        >
          <div style={{ fontSize: "0.8em", letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--gold)", marginBottom: 6 }}>
            Context-Aware AI Standards
          </div>
          <h2 style={{ margin: "0 0 10px", fontSize: "1.8em", fontWeight: 400 }}>
            Strict, Moderate, or Loose &mdash; You Choose the Standard
          </h2>
          <p style={{ margin: "0 0 8px", color: "var(--text-muted)", lineHeight: 1.6, maxWidth: 740 }}>
            Keyword filters can&apos;t tell the difference between an intimate hygiene lookup, a news
            article, a movie, and explicit pornography. Temperance reads the whole day in context.
          </p>
          <StrictnessComparison />
        </div>
      </section>

      {/* ── Core Architecture Pillars ──────────────────────── */}
      <section style={{ padding: "24px 24px 64px", maxWidth: 1080, margin: "0 auto", width: "100%" }}>
        <div style={{ textAlign: "center", fontSize: "0.82em", letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--gold)", marginBottom: 8 }}>
          A Simpler, Smarter Model
        </div>
        <h2 style={{ textAlign: "center", fontSize: "2.1em", margin: "0 0 14px", fontWeight: 400 }}>
          Built for Long-Term Self-Control
        </h2>
        <p style={{ textAlign: "center", color: "var(--text-muted)", maxWidth: 620, margin: "0 auto 44px", fontSize: "1.05em", lineHeight: 1.65 }}>
          Instead of brittle real-time walls that break normal work and train workarounds,
          Temperance pairs lightweight daily logging with one thoughtful end-of-day review.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 22 }}>
          <PillarCard
            num="01"
            title="Quiet Cross-Device Logging"
            items={[
              "Auto-starting, auto-restarting loggers on Linux (systemd), Windows (Task Scheduler + watchdog), and Android (WorkManager + Accessibility recovery)",
              "Browser activity, searches, window sessions, plus multi-monitor & mobile on-device OCR (zero screenshots uploaded)",
              "Circumvention safeguards: Chromium Incognito/Guest/Tor policies, 30s unlogged browser guard, Android FLAG_SECURE & app-install alerts, and offline-queued tamper alerts",
              "Exact per-platform app exemptions for password managers & work tools — every change immediately notifies your partner",
            ]}
          />
          <PillarCard
            num="02"
            title="One High-Reasoning Daily Review"
            items={[
              "Clean-day privacy: when there are no concerns, reports stay brief and high-level — never an invasive personal story",
              "Timezone-accurate full-day reviews with automatic multi-part splitting on busy days so nothing is ever truncated",
              "Distinguishes clinical/hygiene lookups, news, fleeting scroll-past, and cleanup actions from intentional engagement",
              "Offline-safe buffering (14-day catch-up); reviewed raw logs auto-purge in 48h while daily reports stay in Recent Days",
            ]}
          />
          <PillarCard
            num="03"
            title="Shared Report & Partner Memory"
            items={[
              "Delivered via Email and/or Web Push — outgoing emails are permanently purged from the sender's mailbox right after delivery",
              "Users can add honest context notes directly on any flagged item; partners can click 'Legitimate Use — Teach AI'",
              "Transparent accountability: pausing, switching accounts, removing devices, or changing AI/policy settings alerts your partner",
              "Works immediately with Managed Gemini AI — or optionally plug in your own API key (9+ cloud providers) in Advanced settings",
            ]}
          />
        </div>
      </section>

      {/* ── Privacy & Open-Source Trust Strip ──────────────── */}
      <section
        style={{
          background: "var(--header-bg)",
          color: "#ffffff",
          padding: "56px 24px",
        }}
      >
        <div style={{ maxWidth: 1080, margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: 32 }}>
            <div style={{ fontSize: "0.8em", letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--gold)", marginBottom: 8 }}>
              Privacy &amp; Transparency by Architecture
            </div>
            <h2 style={{ margin: "0 0 10px", fontSize: "1.9em", fontWeight: 400 }}>
              Built to Be Trusted &mdash; and Verified
            </h2>
            <p style={{ margin: "0 auto", maxWidth: 620, color: "rgba(255,255,255,0.7)", lineHeight: 1.6 }}>
              Every line of Temperance v2 is MIT open-source. Audit it yourself, or self-host your own instance.
            </p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 16 }}>
            {[
              { title: "Zero Screenshots Uploaded", body: "In-app OCR runs strictly in memory on your device; only short text snippets are synced." },
              { title: "Clean-Day Privacy & 48h Purge", body: "Clean days get only a broad summary; PII is scrubbed and reviewed raw logs auto-purge within 48h." },
              { title: "Zero-Content Admin & Sent Purge", body: "Sent report emails are permanently wiped from the sender's mailbox immediately; admins never see user logs or reports." },
              { title: "100% Open-Source (MIT)", body: "Inspect the desktop, extension, Android, and webapp code on GitHub or deploy your own." },
            ].map((t) => (
              <div
                key={t.title}
                style={{
                  background: "rgba(255,255,255,0.05)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  borderRadius: 12,
                  padding: "18px 18px",
                }}
              >
                <div style={{ fontWeight: 600, color: "var(--gold)", marginBottom: 6 }}>{t.title}</div>
                <div style={{ fontSize: "0.9em", color: "rgba(255,255,255,0.75)", lineHeight: 1.55 }}>{t.body}</div>
              </div>
            ))}
          </div>
          <div style={{ textAlign: "center", marginTop: 32, display: "flex", gap: 14, justifyContent: "center", flexWrap: "wrap" }}>
            <Link href="/privacy" style={secondaryBtn}>
              Read Full Privacy Policy
            </Link>
            <Link href="/faq" style={secondaryBtn}>
              Read FAQ
            </Link>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}

function PillarCard({ num, title, items }: { num: string; title: string; items: string[] }) {
  return (
    <div
      style={{
        background: "var(--bg-card)",
        border: "1px solid var(--border)",
        borderRadius: 12,
        padding: "26px 24px",
        boxShadow: "0 2px 14px var(--shadow)",
      }}
    >
      <div style={{ color: "var(--gold)", fontSize: "0.9em", letterSpacing: "0.1em", marginBottom: 6 }}>
        {num}
      </div>
      <h3 style={{ margin: "0 0 14px", fontSize: "1.3em", fontWeight: 600 }}>{title}</h3>
      <ul style={{ margin: 0, paddingLeft: 18, color: "var(--text-muted)", lineHeight: 1.65 }}>
        {items.map((item, idx) => (
          <li key={idx} style={{ marginBottom: 8 }}>
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

const primaryBtn: React.CSSProperties = {
  display: "inline-block",
  padding: "13px 30px",
  borderRadius: 8,
  background: "var(--gold)",
  color: "#12182b",
  fontSize: "1.05em",
  fontWeight: 600,
  textDecoration: "none",
};

const secondaryBtn: React.CSSProperties = {
  display: "inline-block",
  padding: "12px 26px",
  borderRadius: 8,
  border: "1px solid rgba(255,255,255,0.3)",
  background: "transparent",
  color: "#fff",
  fontSize: "1.0em",
  textDecoration: "none",
};
