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
            Temperance runs quietly on your computer and phone, then sends you and someone you trust
            one clear, honest daily summary &mdash; helping you build lasting self-control without
            constant popups or false alarms.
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
              Download the App
            </Link>
          </div>
          <p style={{ marginTop: 16, fontSize: "0.9em", color: "var(--hero-subtle)" }}>
            Free to start &middot; Works right out of the box &middot; Nothing technical to configure.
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
          Built for everyday people. Everything works with sensible defaults, and you can adjust
          settings anytime later if you want.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 18 }}>
          {[
            {
              step: "Step 1",
              title: "Create Your Account",
              body: "Sign up in 30 seconds. Balanced daily reviews are turned on automatically.",
            },
            {
              step: "Step 2",
              title: "Invite Someone You Trust",
              body: "Connect with a friend, spouse, or accountability partner — and you can be theirs too.",
            },
            {
              step: "Step 3",
              title: "Install on Your Devices",
              body: "Install the lightweight app on your Windows PC, Linux PC, or Android phone and sign in once.",
            },
            {
              step: "Step 4",
              title: "Get One Daily Summary",
              body: "Each evening, you and your partner receive a calm summary — brief on clean days, honest when something needs a talk.",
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
            Smart Context, Fewer False Alarms
          </div>
          <h2 style={{ margin: "0 0 10px", fontSize: "1.8em", fontWeight: 400 }}>
            Strict, Moderate, or Loose &mdash; You Pick the Standard
          </h2>
          <p style={{ margin: "0 0 8px", color: "var(--text-muted)", lineHeight: 1.6, maxWidth: 740 }}>
            Old-school filters can&apos;t tell the difference between a health search, a news
            article, a movie, and explicit pornography. Temperance looks at the full context of your
            day so normal life doesn&apos;t trigger false alarms.
          </p>
          <StrictnessComparison />
        </div>
      </section>

      {/* ── Core Architecture Pillars ──────────────────────── */}
      <section style={{ padding: "24px 24px 64px", maxWidth: 1080, margin: "0 auto", width: "100%" }}>
        <div style={{ textAlign: "center", fontSize: "0.82em", letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--gold)", marginBottom: 8 }}>
          Simple, Honest Accountability
        </div>
        <h2 style={{ textAlign: "center", fontSize: "2.1em", margin: "0 0 14px", fontWeight: 400 }}>
          Built for Long-Term Self-Control
        </h2>
        <p style={{ textAlign: "center", color: "var(--text-muted)", maxWidth: 620, margin: "0 auto 44px", fontSize: "1.05em", lineHeight: 1.65 }}>
          Instead of frustrating blocks that interrupt normal work and tempt you to find
          workarounds, Temperance stays quiet all day and gives you one honest check-in each night.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 22 }}>
          <PillarCard
            num="01"
            title="Runs Quietly in the Background"
            items={[
              "Works on Windows, Linux, and Android without popups, broken sites, or interruptions",
              "Starts automatically with your device and restarts itself if closed or interrupted",
              "Alerts your partner if it's paused, turned off, or if you use a private or unmonitored browser",
              "Exclude private apps like banking or password managers — your partner is notified of any changes",
            ]}
          />
          <PillarCard
            num="02"
            title="Respects Your Privacy on Clean Days"
            items={[
              "When nothing concerning happened, your partner just gets a brief, high-level note — never a play-by-play of your day",
              "Tells the difference between health searches, news, accidental scroll-past, and intentional viewing",
              "Catches up automatically after offline time and handles busy days completely without cutting off",
              "Optional check-ins for other habits too, like gambling, doomscrolling, or personal goals",
            ]}
          />
          <PillarCard
            num="03"
            title="Made for Real Conversations"
            items={[
              "Delivered every evening by email or notification to both you and your partner",
              "Add a quick note on any flagged item to explain what happened in your own words",
              "Your partner can mark safe work or personal sites as okay so they aren't flagged again",
              "Works out of the box — with optional advanced settings tucked away for power users",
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
              Privacy &amp; Trust
            </div>
            <h2 style={{ margin: "0 0 10px", fontSize: "1.9em", fontWeight: 400 }}>
              Built to Be Trusted &mdash; Not Creepy
            </h2>
            <p style={{ margin: "0 auto", maxWidth: 620, color: "rgba(255,255,255,0.7)", lineHeight: 1.6 }}>
              Accountability shouldn&apos;t feel like surveillance. Temperance is designed to protect
              your everyday privacy and is 100% open-source.
            </p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 16 }}>
            {[
              { title: "No Screenshots Saved", body: "Temperance never saves pictures of your screen or uploads images to any server." },
              { title: "Clean Days Stay Brief", body: "Personal details like emails and card numbers are removed automatically, and daily activity logs are cleared within 48 hours." },
              { title: "Sent Emails Auto-Deleted", body: "Report emails are permanently deleted from our sending mailbox right after delivery — nobody else can read your reports." },
              { title: "Free & Open-Source", body: "The full code is public on GitHub so anyone can verify how it works or run their own private copy." },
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
