import { getCurrentUser } from "@/lib/auth";
import { SiteHeader, SiteFooter } from "@/components/SiteChrome";

export const dynamic = "force-dynamic";

const REPO_URL = "https://github.com/owen-daize/temperance-v2";
const ZIP_URL = "https://github.com/owen-daize/temperance-v2/archive/refs/heads/main.zip";
const APK_URL = "https://github.com/owen-daize/temperance-v2/releases/latest/download/temperance-v2.apk";

export default async function DownloadPage() {
  const user = await getCurrentUser();

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "var(--bg)" }}>
      <SiteHeader isLoggedIn={Boolean(user)} />

      <main style={{ flex: 1, maxWidth: 920, width: "100%", margin: "0 auto", padding: "40px 24px 72px" }}>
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
            <a href={APK_URL} style={goldBtn}>
              &#11015; Download Android APK (v2.1.0)
            </a>
            <a href={ZIP_URL} style={outlineBtn}>
              &#11015; Desktop Package (.zip)
            </a>
            <a href={REPO_URL} target="_blank" rel="noreferrer" style={outlineBtn}>
              GitHub Repo
            </a>
          </div>
        </div>

        {/* Linux */}
        <section style={cardStyle}>
          <div style={cardHeader}>
            <h2 style={{ margin: 0, fontWeight: 600, fontSize: "1.25em" }}>Linux (Ubuntu, Mint, Debian, Pop!_OS)</h2>
            <span style={badgeOk}>v2.1.0 Ready</span>
          </div>
          <p style={{ color: "var(--text-muted)", lineHeight: 1.55 }}>
            Installs an auto-starting, auto-restarting <code>systemd</code> daily logger daemon
            running under your user account (with multi-monitor &amp; Wayland on-device OCR,
            offline-queued tamper alerts, 30-second unlogged browser guard, pure-Python CRX3 browser
            policy installer, and a <strong>Temperance</strong> app-menu launcher).
          </p>
          <pre style={codeBlock}>
{`git clone https://github.com/owen-daize/temperance-v2.git
cd temperance-v2
sudo bash desktop/install_linux.sh`}
          </pre>
          <p style={{ fontSize: "0.9em", color: "var(--text-muted)", marginBottom: 0 }}>
            Then open <strong>Temperance</strong> from your application menu, click{" "}
            <strong>Sign In &amp; Link Device</strong>, and load the browser extension below.
          </p>
        </section>

        {/* Windows */}
        <section style={cardStyle}>
          <div style={cardHeader}>
            <h2 style={{ margin: 0, fontWeight: 600, fontSize: "1.25em" }}>Windows (10 &amp; 11)</h2>
            <span style={badgeOk}>v2.1.0 Ready</span>
          </div>
          <p style={{ color: "var(--text-muted)", lineHeight: 1.55 }}>
            Uses the exact same unified Python logger &amp; UI as Linux, installed into{" "}
            <code>%ProgramData%\TemperanceV2</code> with an interactive-session Task Scheduler task
            (<code>RestartOnFailure</code>), Run-key backup, windowless watchdog, pure-Python CRX3
            signing (no OpenSSL required), and all-users Start Menu + Desktop shortcuts.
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
              Open the <strong>Temperance</strong> shortcut on your Desktop or Start Menu to sign
              in, link your device, and run the First-Time Readiness Audit.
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
            Lightweight v2.1.0 passive loggers with session persistence across browser sleep,
            zero blocking overlays, zero real-time AI calls, and automatic snippet skipping on
            banking and password-manager sites.
          </p>
          <ul style={{ color: "var(--text-muted)", lineHeight: 1.75, paddingLeft: 20, marginBottom: 0 }}>
            <li>
              <strong>1-Click Install (Recommended):</strong> Open the{" "}
              <strong>Temperance</strong> desktop app and click any detected browser (<strong>Chrome</strong>,{" "}
              <strong>Brave</strong>, <strong>Edge</strong>, <strong>Vivaldi</strong>,{" "}
              <strong>Opera</strong>, or <strong>Firefox</strong>) — it packs a locally signed
              CRX3/XPI, installs the managed browser policy, and enforces Incognito/Guest/Tor
              anti-bypass rules automatically.
            </li>
            <li>
              <strong>Manual Fallback (Chromium):</strong> Open <code>chrome://extensions</code>{" "}
              &rarr; enable <em>Developer mode</em> &rarr; <strong>Load unpacked</strong> &rarr;
              select <code>extension-chromium/</code> (also enable <em>Allow in Incognito</em> on
              personal Windows PCs where Chrome ignores local enterprise policies).
            </li>
            <li>
              <strong>Manual Fallback (Firefox):</strong> Standard Firefox Release requires
              Mozilla-signed add-ons; use <strong>Firefox ESR</strong> for permanent local policy
              installs, or load <code>extension-firefox/manifest.json</code> via{" "}
              <code>about:debugging</code>.
            </li>
          </ul>
        </section>

        {/* Android */}
        <section style={cardStyle}>
          <div style={cardHeader}>
            <h2 style={{ margin: 0, fontWeight: 600, fontSize: "1.25em" }}>Android (8.0+ / On-Device OCR on 11+)</h2>
            <span style={badgeOk}>v2.1.0 APK Ready</span>
          </div>
          <p style={{ color: "var(--text-muted)", lineHeight: 1.55 }}>
            Uses Android&apos;s Accessibility Service + offline on-device ML Kit OCR (with zero
            uploaded screenshots), WorkManager watchdog &amp; Accessibility auto-recovery, dynamic
            app-install monitoring, <code>FLAG_SECURE</code> Incognito browser detection, persistent
            offline queuing &amp; exemptions, dwell-time tracking, Device Admin v2 alerts, and
            built-in OTA updates.
          </p>
          <div style={{ margin: "16px 0" }}>
            <a href={APK_URL} style={goldBtn}>
              &#11015; Download Temperance Android APK (v2.1.0)
            </a>
          </div>
          <ol style={{ color: "var(--text-muted)", lineHeight: 1.75, paddingLeft: 20, marginBottom: 12 }}>
            <li>Download and tap <code>temperance-v2.apk</code> on your Android phone to install.</li>
            <li>
              Open <strong>Temperance &rarr; Setup</strong>, sign in or create an account, then tap{" "}
              <strong>Enable Accessibility</strong> and tap Temperance once (triggers Android&apos;s{" "}
              <em>Restricted setting</em> dialog &rarr; tap OK).
            </li>
            <li>
              Return to Setup, tap <strong>Open App Info</strong> &rarr; tap the top-right{" "}
              <strong>&#8942; menu</strong> &rarr; <strong>Allow restricted settings</strong>, then
              go back to Accessibility and turn Temperance on.
            </li>
            <li>
              Grant <strong>Usage Access</strong>, <strong>Unrestricted Battery</strong>, and
              optional <strong>Uninstall Protection</strong>.
            </li>
          </ol>
          <p style={{ fontSize: "0.86em", color: "var(--text-muted)", marginBottom: 0 }}>
            Prefer building from source? Run <code>cd android &amp;&amp; ./gradlew :app:assembleRelease</code>{" "}
            (or <code>:app:assembleDebug</code> for local testing) from the{" "}
            <a href={REPO_URL} target="_blank" rel="noreferrer" style={{ color: "var(--gold)" }}>
              open-source GitHub repo
            </a>
            .
          </p>
        </section>
      </main>
      <SiteFooter />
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
