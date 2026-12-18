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
            Download Temperance
          </h1>
          <p style={{ color: "var(--text-muted)", fontSize: "1.06em", maxWidth: 620, margin: "0 auto", lineHeight: 1.6 }}>
            Install the app on your computer or Android phone, sign in once, and Temperance runs
            quietly in the background from then on.
          </p>
          <div style={{ marginTop: 20, display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <a href={APK_URL} style={goldBtn}>
              &#11015; Android App (v2.1.0)
            </a>
            <a href={ZIP_URL} style={outlineBtn}>
              &#11015; Windows / Linux Package (.zip)
            </a>
            <a href={REPO_URL} target="_blank" rel="noreferrer" style={outlineBtn}>
              GitHub Repo
            </a>
          </div>
        </div>

        {/* Windows */}
        <section style={cardStyle}>
          <div style={cardHeader}>
            <h2 style={{ margin: 0, fontWeight: 600, fontSize: "1.25em" }}>Windows (10 &amp; 11)</h2>
            <span style={badgeOk}>v2.1.0 Ready</span>
          </div>
          <p style={{ color: "var(--text-muted)", lineHeight: 1.55 }}>
            Starts automatically whenever you turn on your PC, restarts itself if closed, and adds a{" "}
            <strong>Temperance</strong> shortcut to your Start Menu and Desktop.
          </p>
          <ol style={{ color: "var(--text-muted)", lineHeight: 1.75, paddingLeft: 20, marginBottom: 0 }}>
            <li>
              Download and unzip the{" "}
              <a href={ZIP_URL} style={{ color: "var(--gold)" }}>
                Temperance Desktop Package
              </a>{" "}
              (requires{" "}
              <a href="https://www.python.org/downloads/" target="_blank" rel="noreferrer" style={{ color: "var(--gold)" }}>
                Python 3.10+
              </a>{" "}
              installed).
            </li>
            <li>
              Open the <code>desktop</code> folder, right-click <code>install_windows.bat</code>,
              and choose <strong>Run as Administrator</strong>.
            </li>
            <li>
              Open <strong>Temperance</strong> from your Start Menu or Desktop, sign in, and click
              your browser inside the app to finish setup.
            </li>
          </ol>
        </section>

        {/* Android */}
        <section style={cardStyle}>
          <div style={cardHeader}>
            <h2 style={{ margin: 0, fontWeight: 600, fontSize: "1.25em" }}>Android (Phone &amp; Tablet)</h2>
            <span style={badgeOk}>v2.1.0 Ready</span>
          </div>
          <p style={{ color: "var(--text-muted)", lineHeight: 1.55 }}>
            Runs quietly in the background across your browsers and apps (never saving or uploading
            screenshots), stays alive automatically, catches up after offline time, and alerts your
            partner if uninstalled or bypassed.
          </p>
          <div style={{ margin: "16px 0" }}>
            <a href={APK_URL} style={goldBtn}>
              &#11015; Download Temperance for Android (v2.1.0)
            </a>
          </div>
          <ol style={{ color: "var(--text-muted)", lineHeight: 1.75, paddingLeft: 20, marginBottom: 12 }}>
            <li>Download and tap <code>temperance-v2.apk</code> on your phone to install.</li>
            <li>
              Open <strong>Temperance &rarr; Setup</strong> and sign in (or create an account).
            </li>
            <li>
              Tap <strong>Enable Accessibility</strong> and tap Temperance once. If Android shows a{" "}
              <em>Restricted setting</em> popup, tap OK, come back to Setup, tap{" "}
              <strong>Open App Info &rarr; &#8942; menu (top right) &rarr; Allow restricted settings</strong>,
              then turn Temperance on in Accessibility.
            </li>
            <li>
              Turn on <strong>Usage Access</strong>, <strong>Unrestricted Battery</strong>, and
              optional <strong>Uninstall Protection</strong>.
            </li>
          </ol>
          <details style={{ fontSize: "0.88em", color: "var(--text-muted)" }}>
            <summary style={{ cursor: "pointer", color: "var(--gold)" }}>
              For developers: build Android from source
            </summary>
            <p style={{ margin: "8px 0 0", lineHeight: 1.55 }}>
              Run <code>cd android &amp;&amp; ./gradlew :app:assembleRelease</code> (or{" "}
              <code>:app:assembleDebug</code> for local testing) from the{" "}
              <a href={REPO_URL} target="_blank" rel="noreferrer" style={{ color: "var(--gold)" }}>
                GitHub repository
              </a>
              .
            </p>
          </details>
        </section>

        {/* Linux */}
        <section style={cardStyle}>
          <div style={cardHeader}>
            <h2 style={{ margin: 0, fontWeight: 600, fontSize: "1.25em" }}>Linux (Ubuntu, Mint, Debian, Pop!_OS)</h2>
            <span style={badgeOk}>v2.1.0 Ready</span>
          </div>
          <p style={{ color: "var(--text-muted)", lineHeight: 1.55 }}>
            Installs an automatic background service under your user account and adds{" "}
            <strong>Temperance</strong> to your application menu.
          </p>
          <pre style={codeBlock}>
{`git clone https://github.com/owen-daize/temperance-v2.git
cd temperance-v2
sudo bash desktop/install_linux.sh`}
          </pre>
          <p style={{ fontSize: "0.9em", color: "var(--text-muted)", marginBottom: 0 }}>
            Then open <strong>Temperance</strong> from your app menu, sign in, and click your
            browser inside the app to enable browser tracking.
          </p>
        </section>

        {/* Browser Add-on */}
        <section style={cardStyle}>
          <div style={cardHeader}>
            <h2 style={{ margin: 0, fontWeight: 600, fontSize: "1.25em" }}>Browser Add-on (Windows &amp; Linux)</h2>
            <span style={badgeInfo}>1-Click Inside the App</span>
          </div>
          <p style={{ color: "var(--text-muted)", lineHeight: 1.55 }}>
            After installing Temperance on your computer, open the <strong>Temperance</strong> app
            and click your browser (<strong>Chrome</strong>, <strong>Brave</strong>,{" "}
            <strong>Edge</strong>, <strong>Vivaldi</strong>, <strong>Opera</strong>, or{" "}
            <strong>Firefox</strong>). It installs automatically and turns off private/incognito
            bypass modes — with zero popups or slowdowns.
          </p>
          <details style={{ fontSize: "0.88em", color: "var(--text-muted)" }}>
            <summary style={{ cursor: "pointer", color: "var(--gold)" }}>
              Manual browser setup &amp; Firefox notes (if 1-click setup needs help)
            </summary>
            <ul style={{ lineHeight: 1.75, paddingLeft: 20, margin: "8px 0 0" }}>
              <li>
                <strong>Chrome / Brave / Edge:</strong> Open <code>chrome://extensions</code> &rarr;
                turn on <em>Developer mode</em> &rarr; click <strong>Load unpacked</strong> &rarr;
                select the <code>extension-chromium</code> folder (and turn on{" "}
                <em>Allow in Incognito</em> if prompted).
              </li>
              <li>
                <strong>Firefox:</strong> Standard Firefox requires Mozilla-signed add-ons; use{" "}
                <strong>Firefox ESR</strong> for permanent automatic setup, or load{" "}
                <code>extension-firefox/manifest.json</code> from <code>about:debugging</code>.
              </li>
            </ul>
          </details>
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
