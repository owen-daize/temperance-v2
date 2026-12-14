"use client";

import { useRouter } from "next/navigation";

export default function HomePage() {
  const router = useRouter();

  return (
    <div style={{ minHeight: "100vh" }}>
      {/* ── Nav ─────────────────────────────────────────────── */}
      <nav
        className="site-nav"
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 100,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "16px 40px",
          background: "rgba(15,15,26,0.88)",
          backdropFilter: "blur(12px)",
          borderBottom: "1px solid var(--hero-border)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: "1.4em", color: "var(--gold)" }}>&#10013;</span>
          <span
            style={{
              fontSize: "1.2em",
              letterSpacing: "0.08em",
              fontWeight: 600,
              color: "#fff",
            }}
          >
            Temperance
          </span>
        </div>
        <div className="nav-buttons" style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <button onClick={() => router.push("/download")} style={navBtn}>
            Download
          </button>
          <button
            onClick={() => router.push("/login")}
            style={{
              ...navBtn,
              background: "rgba(201,168,76,0.15)",
              border: "1px solid rgba(201,168,76,0.4)",
            }}
          >
            Sign In
          </button>
        </div>
      </nav>

      {/* ── Hero ────────────────────────────────────────────── */}
      <section
        style={{
          minHeight: "94vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          padding: "120px 24px 96px",
          background: "var(--hero-bg)",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(ellipse at 50% 30%, rgba(201,168,76,0.09) 0%, transparent 70%)",
            pointerEvents: "none",
          }}
        />
        <div style={{ position: "relative", zIndex: 1, maxWidth: 740 }}>
          <span style={{ fontSize: "3em", color: "var(--gold)", display: "block", marginBottom: 16 }}>
            &#10013;
          </span>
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
              fontSize: "clamp(1em, 2vw, 1.2em)",
              color: "var(--hero-muted)",
              maxWidth: 580,
              margin: "0 auto 38px",
              lineHeight: 1.7,
            }}
          >
            Temperance quietly logs activity across Linux, Windows, and Android, then runs a single
            high-reasoning daily AI review — giving you and your accountability partner a calm,
            nuanced daily report that builds lasting self-control.
          </p>
          <div style={{ display: "flex", gap: 16, justifyContent: "center", flexWrap: "wrap" }}>
            <button onClick={() => router.push("/register")} style={primaryBtn}>
              Create Free Account
            </button>
            <button onClick={() => router.push("/download")} style={secondaryBtn}>
              Download Loggers
            </button>
          </div>
        </div>

        <div
          style={{
            position: "absolute",
            bottom: 38,
            left: "50%",
            transform: "translateX(-50%)",
            textAlign: "center",
            color: "var(--hero-subtle)",
            fontSize: "0.9em",
            maxWidth: 520,
          }}
        >
          <em>&ldquo;I made a covenant with my eyes not to look lustfully at a young woman.&rdquo;</em>
          <br />
          <span style={{ fontSize: "0.85em" }}>&mdash; Job 31:1</span>
        </div>
      </section>

      {/* ── How It Works ───────────────────────────────────── */}
      <section className="section-padding" style={{ padding: "92px 24px 64px", maxWidth: 1080, margin: "0 auto" }}>
        <div style={{ textAlign: "center", fontSize: "0.82em", letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--gold)", marginBottom: 8 }}>
          A Simpler, Smarter Model
        </div>
        <h2 style={{ textAlign: "center", fontSize: "2.2em", margin: "0 0 14px", fontWeight: 400 }}>
          Built for Long-Term Self-Control
        </h2>
        <p style={{ textAlign: "center", color: "var(--text-muted)", maxWidth: 620, margin: "0 auto 52px", fontSize: "1.06em", lineHeight: 1.65 }}>
          Instead of brittle real-time walls that break normal work and train workarounds,
          Temperance pairs lightweight daily logging with one thoughtful end-of-day review.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 22 }}>
          <PillarCard
            num="01"
            title="Quiet Cross-Device Logging"
            items={[
              "Lightweight Linux, Windows, and Android loggers with zero real-time AI interruptions",
              "Browser activity, searches, window sessions, and on-device mobile text extraction",
              "Anti-circumvention safeguards: hardened service, unlogged browser guard, and immediate alert if logging is stopped",
              "Optional first-time device readiness audit for dual-boot, VMs, VPNs, or hidden mobile profiles",
            ]}
          />
          <PillarCard
            num="02"
            title="One High-Reasoning Daily Review"
            items={[
              "Reviews the full day in context — knowing the difference between a hygiene lookup, a news report, mild movie innuendo, and explicit content",
              "Three clear strictness tiers (Strict, Moderate, Loose) plus custom personal watch-out prompts",
              "Three distinct report buckets: High-Confidence Flags, Worth Discussing, and Integrity / Potential Circumvention",
              "Raw daily logs are auto-purged after review — only the distilled report is kept",
            ]}
          />
          <PillarCard
            num="03"
            title="Shared Report & Partner Memory"
            items={[
              "Delivered via Email and/or Push notifications to both user and accountability partner",
              "Users can add honest context notes directly on any flagged item",
              "Partners can click 'Legitimate Use — Teach AI' so vetted work tools or exceptions aren't repeatedly flagged",
              "Free forever with your own API key (Gemini, Claude, or OpenAI), or zero-setup Managed Gemini",
            ]}
          />
        </div>
      </section>

      {/* ── Footer ─────────────────────────────────────────── */}
      <footer
        style={{
          borderTop: "1px solid var(--border)",
          padding: "36px 24px",
          textAlign: "center",
          color: "var(--text-muted)",
          fontSize: "0.9em",
        }}
      >
        Temperance &mdash; Daily AI Accountability for Linux, Windows, and Android
      </footer>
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

const navBtn: React.CSSProperties = {
  padding: "8px 16px",
  borderRadius: 8,
  border: "1px solid rgba(255,255,255,0.2)",
  background: "transparent",
  color: "#fff",
  fontFamily: "inherit",
  fontSize: "0.92em",
  cursor: "pointer",
};

const primaryBtn: React.CSSProperties = {
  padding: "13px 30px",
  borderRadius: 8,
  border: "none",
  background: "var(--gold)",
  color: "#1a1a2e",
  fontFamily: "inherit",
  fontSize: "1.05em",
  fontWeight: 600,
  cursor: "pointer",
};

const secondaryBtn: React.CSSProperties = {
  padding: "13px 30px",
  borderRadius: 8,
  border: "1px solid rgba(255,255,255,0.3)",
  background: "transparent",
  color: "#fff",
  fontFamily: "inherit",
  fontSize: "1.05em",
  cursor: "pointer",
};
