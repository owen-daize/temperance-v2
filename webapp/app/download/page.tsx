import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { TemperanceLogo } from "@/components/TemperanceLogo";

export const dynamic = "force-dynamic";

const REPO_URL = "https://github.com/owen-daize/temperance-v2";
const ZIP_URL = "https://github.com/owen-daize/temperance-v2/archive/refs/heads/main.zip";

export default async function DownloadPage() {
  const user = await getCurrentUser();

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)" }}>
      {/* Header */}
      <header
        style={{
          background: "var(--header-bg)",
          color: "white",
          padding: "16px 28px",
          borderBottom: "1px solid rgba(201,168,76,0.25)",
        }}
      >
        <div
          style={{
            maxWidth: 920,
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <Link
            href={user ? "/dashboard" : "/home"}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              color: "#fff",
              textDecoration: "none",
            }}
          >
            <TemperanceLogo size={30} />
            <span style={{ fontSize: "1.2em", letterSpacing: "0.06em", fontWeight: 600 }}>
              Temperance
            </span>
          </Link>

          <div style={{ display: "flex", gap: 10 }}>
            {user ? (
              <Link href="/dashboard" style={navBtn}>
                &larr; Back to Dashboard
              </Link>
            ) : (
              <Link href="/login" style={navBtn}>
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      <main style={{ maxWidth: 920, margin: "0 auto", padding: "40px 24px 72px" }}>
        <div style={{ textAlign: "center", marginBottom: 36 }}>
          <h1 style={{ fontSize: "2.2em", margin: "0 0 10px", fontWeight: 400 }}>
            Download Temperance v2 Loggers
          </h1>
          <p style={{ color: "var(--text-muted)", fontSize: "1.06em", maxWidth: 620, margin: "0 auto", lineHeight: 1.6 }}>
            Install the lightweight daily logger on your Linux PC, Windows PC, or Android phone, then
            sign in with your Temperance account to link the device and run the optional First-Time
            Readiness Audit.
          </p>
          <div style={{ marginTop: 20, display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <a href={ZIP_URL} style={goldBtn}>
              &#11015; Download Full v2 Package (.zip)
            </a>
            <a href={REPO_URL} target="_blank" rel="noreferrer" style={outlineBtn}>
              View Open-Source Repo on GitHub
            </a>
          </div>
        </div>

        {/* Linux */}
        <section style={cardStyle}>
          <div style={cardHeader}>
            <h2 style={{ margin: 0, fontWeight: 600, fontSize: "1.25em" }}>Linux (Ubuntu, Mint, Debian, Pop!_OS)</h2>
            <span style={badgeOk}>v2.0.0 Ready</span>
          </div>
          <p style={{ color: "var(--text-muted)", lineHeight: 1.55 }}>
            Installs the hardened <code>systemd</code> daily logger daemon (with on-device in-app OCR
            for Steam, Discord, media players &amp; PDFs), the 30-second unlogged browser guard, and
            the minimal desktop status UI.
          </p>
          <pre style={codeBlock}>
{`git clone https://github.com/owen-daize/temperance-v2.git
cd temperance-v2
sudo bash desktop/install_linux.sh`}
          </pre>
          <p style={{ fontSize: "0.9em", color: "var(--text-muted)", marginBottom: 0 }}>
            Then open <strong>Temperance v2</strong> from your application menu, click{" "}
            <strong>Sign In &amp; Link Device</strong>, and load the browser extension below.
          </p>
        </section>

        {/* Windows */}
        <section style={cardStyle}>
          <div style={cardHeader}>
            <h2 style={{ margin: 0, fontWeight: 600, fontSize: "1.25em" }}>Windows (10 &amp; 11)</h2>
            <span style={badgeOk}>v2.0.0 Ready</span>
          </div>
          <p style={{ color: "var(--text-muted)", lineHeight: 1.55 }}>
            Uses the exact same unified Python logger &amp; UI as Linux, installed into{" "}
            <code>%ProgramData%\TemperanceV2</code> with an interactive-session auto-start Task
            Scheduler service (required for window titles and in-app OCR) and a Desktop shortcut.
          </p>
          <ol style={{ color: "var(--text-muted)", lineHeight: 1.75, paddingLeft: 20 }}>
            <li>
              Download and extract the{" "}
              <a href={ZIP_URL} style={{ color: "var(--gold)" }}>
                Temperance v2 ZIP package
              </a>{" "}
              (requires Python 3.10+ on PATH).
            </li>
            <li>
              Right-click <code>desktop\install_windows.bat</code> &rarr;{" "}
              <strong>Run as Administrator</strong>.
            </li>
            <li>
              Open the <strong>Temperance v2</strong> shortcut on your Desktop to sign in, link your
              device, and run the First-Time Readiness Audit.
            </li>
          </ol>
        </section>

        {/* Passive Browser Extensions */}
        <section style={cardStyle}>
          <div style={cardHeader}>
            <h2 style={{ margin: 0, fontWeight: 600, fontSize: "1.25em" }}>Passive Browser Extensions (Desktop)</h2>
            <span style={badgeInfo}>Required for Desktop Browsers</span>
          </div>
          <p style={{ color: "var(--text-muted)", lineHeight: 1.55 }}>
            Lightweight v2.0.0 passive loggers — zero blocking overlays, zero real-time AI calls, and
            automatic snippet skipping on banking and password-manager sites.
          </p>
          <ul style={{ color: "var(--text-muted)", lineHeight: 1.75, paddingLeft: 20, marginBottom: 0 }}>
            <li>
              <strong>Chrome / Brave / Edge / Vivaldi / Opera:</strong> Open{" "}
              <code>chrome://extensions</code> &rarr; enable <em>Developer mode</em> &rarr;{" "}
              <strong>Load unpacked</strong> &rarr; select <code>extension-chromium/</code>.
            </li>
            <li>
              <strong>Firefox:</strong> Open <code>about:debugging#/runtime/this-firefox</code>{" "}
              &rarr; <strong>Load Temporary Add-on</strong> &rarr; select{" "}
              <code>extension-firefox/manifest.json</code>.
            </li>
          </ul>
        </section>

        {/* Android */}
        <section style={cardStyle}>
          <div style={cardHeader}>
            <h2 style={{ margin: 0, fontWeight: 600, fontSize: "1.25em" }}>Android (8.0+ / OCR on 11+)</h2>
            <span style={badgeOk}>Source Ready</span>
          </div>
          <p style={{ color: "var(--text-muted)", lineHeight: 1.55 }}>
            Uses Android&apos;s Accessibility Service + on-device ML Kit OCR (sees inside every
            browser, Netflix, social feeds, and apps with zero uploaded screenshots), plus Device
            Admin uninstall protection and the mobile Readiness Audit scanner.
          </p>
          <pre style={codeBlock}>
{`cd temperance-v2/android
./gradlew :app:assembleDebug`}
          </pre>
          <p style={{ fontSize: "0.9em", color: "var(--text-muted)", marginBottom: 0 }}>
            Install the built APK on your phone, open the <strong>Setup</strong> tab to grant
            Accessibility + Device Admin + Battery Exemption, and sign in to link it.
          </p>
        </section>
      </main>
    </div>
  );
}

const navBtn: React.CSSProperties = {
  padding: "8px 16px",
  borderRadius: 8,
  border: "1px solid rgba(201,168,76,0.45)",
  background: "rgba(201,168,76,0.16)",
  color: "#fff",
  textDecoration: "none",
  fontSize: "0.92em",
};

const goldBtn: React.CSSProperties = {
  display: "inline-block",
  padding: "12px 24px",
  borderRadius: 8,
  background: "linear-gradient(135deg, #c9a84c, #b8963a)",
  color: "#1a1a2e",
  fontWeight: 600,
  textDecoration: "none",
};

const outlineBtn: React.CSSProperties = {
  display: "inline-block",
  padding: "12px 22px",
  borderRadius: 8,
  border: "1px solid var(--border)",
  background: "var(--bg-card)",
  color: "var(--text)",
  textDecoration: "none",
};

const cardStyle: React.CSSProperties = {
  background: "var(--bg-card)",
  border: "1px solid var(--border)",
  borderRadius: 12,
  padding: "24px",
  marginBottom: 18,
  boxShadow: "0 2px 12px var(--shadow)",
};

const cardHeader: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  flexWrap: "wrap",
  gap: 8,
  marginBottom: 10,
};

const badgeOk: React.CSSProperties = {
  background: "#ecfdf5",
  color: "#166534",
  border: "1px solid #86efac",
  padding: "3px 10px",
  borderRadius: 12,
  fontSize: "0.8em",
  fontWeight: 600,
};

const badgeInfo: React.CSSProperties = {
  background: "#eff6ff",
  color: "#1e40af",
  border: "1px solid #93c5fd",
  padding: "3px 10px",
  borderRadius: 12,
  fontSize: "0.8em",
  fontWeight: 600,
};

const codeBlock: React.CSSProperties = {
  background: "#1a1a2e",
  color: "#e8e4dc",
  padding: "12px 14px",
  borderRadius: 8,
  fontSize: "0.86em",
  overflowX: "auto",
  lineHeight: 1.55,
};
