"use client";

import { useRouter } from "next/navigation";

export default function DownloadPage() {
  const router = useRouter();

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)" }}>
      {/* Header */}
      <header style={{
        background: "var(--header-bg)",
        color: "white",
        padding: "16px 32px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
      }}>
        <div
          onClick={() => router.push("/")}
          style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}
        >
          <span style={{ fontSize: "1.4em", color: "var(--gold)" }}>&#10013;</span>
          <span style={{ fontSize: "1.2em", letterSpacing: "0.06em", fontWeight: 600 }}>Temperance</span>
        </div>
        <div className="nav-buttons" style={{ display: "flex", gap: 12 }}>
          <button onClick={() => router.push("/login")} style={{
            background: "rgba(201,168,76,0.15)",
            border: "1px solid rgba(201,168,76,0.4)",
            color: "white",
            padding: "8px 20px",
            borderRadius: 6,
            cursor: "pointer",
            fontFamily: "inherit",
            fontSize: "0.9em",
          }}>Sign In</button>
        </div>
      </header>

      <main style={{ maxWidth: 800, margin: "0 auto", padding: "48px 24px" }}>
        <div style={{ textAlign: "center", marginBottom: 40 }}>
          <h1 style={{ fontSize: "2.2em", color: "var(--text)", marginBottom: 8 }}>
            Download Temperance
          </h1>
          <p style={{ color: "var(--text-muted)", fontSize: "1.1em", maxWidth: 520, margin: "0 auto" }}>
            Install on your devices to enable content monitoring and accountability.
          </p>
        </div>

        {/* Linux */}
        <div style={{
          background: "var(--bg-card)",
          borderRadius: 12,
          padding: "28px 24px",
          border: "1px solid var(--border)",
          marginBottom: 20,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
            <span style={{ fontSize: "1.5em" }}>&#128039;</span>
            <h3 style={{ margin: 0, fontSize: "1.2em", color: "var(--text)" }}>Linux</h3>
            <span style={{
              background: "#166534",
              color: "white",
              padding: "3px 12px",
              borderRadius: 10,
              fontSize: "0.8em",
              fontWeight: 600,
            }}>Available</span>
          </div>
          <p style={{ color: "var(--text-muted)", marginBottom: 16, lineHeight: 1.5 }}>
            Supports Ubuntu, Linux Mint, Debian, and other Debian-based distributions.
            Requires root access for DNS blocking and service installation.
          </p>
          <div style={{ marginBottom: 16 }}>
            <a
              href="/releases/temperance-linux.tgz"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                background: "linear-gradient(135deg, #c9a84c, #b8963a)",
                color: "#1a1a2e",
                padding: "12px 28px",
                borderRadius: 8,
                fontWeight: 600,
                fontSize: "1em",
                textDecoration: "none",
                fontFamily: "inherit",
              }}
            >
              &#11015; Download (.tar.gz)
            </a>
          </div>
          <div style={{
            background: "var(--bg)",
            borderRadius: 8,
            padding: 16,
            marginBottom: 16,
            border: "1px solid var(--border)",
          }}>
            <p style={{ margin: "0 0 8px", fontWeight: 600, color: "var(--text)", fontSize: "0.95em" }}>Quick Install</p>
            <code style={{
              display: "block",
              padding: 12,
              background: "#1a1a2e",
              color: "#e0e0e0",
              borderRadius: 6,
              fontSize: "0.85em",
              overflowX: "auto",
              lineHeight: 1.6,
              whiteSpace: "pre-wrap",
              wordBreak: "break-all",
            }}>
              {`curl -sL ${typeof window !== "undefined" ? window.location.origin : ""}/releases/temperance-linux.tgz | sudo tar xz -C /opt && sudo bash /opt/temperance-dist/install.sh`}
            </code>
          </div>
          <div style={{ fontSize: "0.9em", color: "var(--text-muted)" }}>
            <strong style={{ color: "var(--text)" }}>What gets installed:</strong>
            <ul style={{ margin: "8px 0", paddingLeft: 20, lineHeight: 1.8 }}>
              <li>Browser extensions for Chrome / Edge / Brave / Opera / Vivaldi / Firefox</li>
              <li>AI-powered SmartWatch browser monitoring</li>
              <li>Application monitoring and blocking</li>
              <li>Scheduled Special Blocks (bedtime, productivity, etc.)</li>
              <li>Desktop GUI for configuration</li>
              <li>Background service with auto-restart</li>
              <li>Emergency health monitoring with auto-shutdown</li>
            </ul>
          </div>
        </div>

        {/* Windows */}
        <div style={{
          background: "var(--bg-card)",
          borderRadius: 12,
          padding: "28px 24px",
          border: "1px solid var(--border)",
          marginBottom: 32,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
            <span style={{ fontSize: "1.5em" }}>&#128187;</span>
            <h3 style={{ margin: 0, fontSize: "1.2em", color: "var(--text)" }}>Windows</h3>
            <span style={{
              background: "#166534",
              color: "white",
              padding: "3px 12px",
              borderRadius: 10,
              fontSize: "0.8em",
              fontWeight: 600,
            }}>Available</span>
          </div>
          <p style={{ color: "var(--text-muted)", marginBottom: 16, lineHeight: 1.5 }}>
            Supports Windows 10 and Windows 11 (64-bit). Requires administrator privileges
            for service installation and firewall configuration.
          </p>
          <div style={{ marginBottom: 16 }}>
            <a
              href="/releases/TemperanceSetup.exe"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                background: "linear-gradient(135deg, #c9a84c, #b8963a)",
                color: "#1a1a2e",
                padding: "12px 28px",
                borderRadius: 8,
                fontWeight: 600,
                fontSize: "1em",
                textDecoration: "none",
                fontFamily: "inherit",
              }}
            >
              &#11015; Download Installer (.exe)
            </a>
          </div>
          <div style={{
            background: "var(--bg)",
            borderRadius: 8,
            padding: 16,
            marginBottom: 16,
            border: "1px solid var(--border)",
          }}>
            <p style={{ margin: "0 0 8px", fontWeight: 600, color: "var(--text)", fontSize: "0.95em" }}>Installation</p>
            <ol style={{ margin: 0, paddingLeft: 20, color: "var(--text-muted)", lineHeight: 1.8, fontSize: "0.9em" }}>
              <li>Run the downloaded <strong style={{ color: "var(--text)" }}>TemperanceSetup.exe</strong></li>
              <li>Follow the setup wizard (Next &rarr; Next &rarr; Install)</li>
              <li>The installer handles everything automatically (Python, dependencies, service, browser extensions)</li>
            </ol>
          </div>
          <div style={{ fontSize: "0.9em", color: "var(--text-muted)" }}>
            <strong style={{ color: "var(--text)" }}>What gets installed:</strong>
            <ul style={{ margin: "8px 0", paddingLeft: 20, lineHeight: 1.8 }}>
              <li>Auto-installed browser extensions (Chrome, Edge, Brave, Vivaldi, Opera, Firefox)</li>
              <li>AI-powered SmartWatch browser monitoring</li>
              <li>Firewall rule for the local block server</li>
              <li>Desktop GUI for configuration</li>
              <li>Background Windows service with auto-start and auto-restart</li>
              <li>Uninstall protection gated by accountability level</li>
              <li>Setup wizard for guided first-time configuration</li>
            </ul>
          </div>
        </div>

        {/* Android */}
        <div style={{
          background: "var(--bg-card)",
          borderRadius: 12,
          padding: "28px 24px",
          border: "1px solid var(--border)",
          marginBottom: 32,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
            <span style={{ fontSize: "1.5em" }}>&#128241;</span>
            <h3 style={{ margin: 0, fontSize: "1.2em", color: "var(--text)" }}>Android</h3>
            <span style={{
              background: "#b8860b",
              color: "white",
              padding: "3px 12px",
              borderRadius: 10,
              fontSize: "0.8em",
              fontWeight: 600,
            }}>Beta</span>
          </div>
          <p style={{ color: "var(--text-muted)", marginBottom: 16, lineHeight: 1.5 }}>
            Supports Android 8.0+ (API 26). Uses the Android accessibility service
            to read visible text in every app &mdash; no VPN, no DNS hijacking, just
            the same AI classifier the desktop version uses.
          </p>
          <div style={{ marginBottom: 16 }}>
            <a
              href="/releases/temperance-android.apk"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                background: "linear-gradient(135deg, #c9a84c, #b8963a)",
                color: "#1a1a2e",
                padding: "12px 28px",
                borderRadius: 8,
                fontWeight: 600,
                fontSize: "1em",
                textDecoration: "none",
                fontFamily: "inherit",
              }}
            >
              &#11015; Download APK
            </a>
          </div>
          <div style={{
            background: "var(--bg)",
            borderRadius: 8,
            padding: 16,
            marginBottom: 16,
            border: "1px solid var(--border)",
          }}>
            <p style={{ margin: "0 0 8px", fontWeight: 600, color: "var(--text)", fontSize: "0.95em" }}>Installation</p>
            <ol style={{ margin: 0, paddingLeft: 20, color: "var(--text-muted)", lineHeight: 1.8, fontSize: "0.9em" }}>
              <li>Enable &quot;Install from unknown sources&quot; for your browser</li>
              <li>Tap the downloaded APK to install</li>
              <li>Open Temperance and complete the Setup tab &mdash; it walks you through
                grant the five permissions the app needs</li>
              <li>Optional: for maximum tamper-resistance, enable the device admin in Setup step 4</li>
            </ol>
          </div>
          <div style={{ fontSize: "0.9em", color: "var(--text-muted)" }}>
            <strong style={{ color: "var(--text)" }}>What gets installed:</strong>
            <ul style={{ margin: "8px 0", paddingLeft: 20, lineHeight: 1.8 }}>
              <li>Accessibility-service content monitor (every app, not just browsers)</li>
              <li>AI-powered classification (Gemini, Anthropic, OpenAI, or custom endpoint)</li>
              <li>Community URL blocklists (StevenBlack, blocklistproject, nextdns)</li>
              <li>Full-screen block overlay with scripture verses and countdown lock</li>
              <li>Three accountability levels: Unsafe, Moderate, Strict (partner required for Moderate/Strict)</li>
              <li>Challenge layer &mdash; math, password, phrase, timer challenges gate settings and block dismissal</li>
              <li>Partner notifications and approval flows (Moderate / Strict)</li>
              <li>Social media hard-blocking by platform</li>
              <li>Fuzzy URL matching for domain-hopping detection</li>
              <li>Scheduled blocking protocols (bedtime, full block, productivity, etc.)</li>
              <li>App install monitoring + optional install blocking via Device Owner mode</li>
              <li>Device-admin-gated uninstall protection</li>
            </ul>
          </div>
        </div>

        {/* Dominion Launcher */}
        <div style={{
          background: "var(--bg-card)",
          borderRadius: 12,
          padding: "28px 24px",
          border: "1px solid var(--border)",
          marginBottom: 20,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
            <span style={{ fontSize: "1.5em" }}>&#9878;</span>
            <h3 style={{ margin: 0, fontSize: "1.2em", color: "var(--text)" }}>Dominion Launcher</h3>
            <span style={{
              background: "#166534",
              color: "white",
              padding: "3px 12px",
              borderRadius: 10,
              fontSize: "0.8em",
              fontWeight: 600,
            }}>Android</span>
          </div>
          <p style={{ color: "var(--text-muted)", marginBottom: 16, lineHeight: 1.5 }}>
            A custom Android launcher that helps you exercise dominion over your phone.
            App curation, screen time limits, social mode, and alarm challenges &mdash;
            designed to pair with Temperance for complete phone discipline.
          </p>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <a
              href="/dominion-latest.apk"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                background: "linear-gradient(135deg, #c9a84c, #b8963a)",
                color: "#1a1a2e",
                padding: "12px 28px",
                borderRadius: 8,
                fontWeight: 600,
                fontSize: "1em",
                textDecoration: "none",
                fontFamily: "inherit",
              }}
            >
              &#11015; Download APK
            </a>
            <a href="/dominion" style={{ color: "var(--gold)", fontSize: "0.95em" }}>
              Learn more &rarr;
            </a>
          </div>
        </div>

        {/* After installation */}
        <div style={{
          background: "var(--bg-card)",
          borderRadius: 12,
          padding: "28px 24px",
          border: "1px solid var(--border)",
        }}>
          <h3 style={{ margin: "0 0 16px", color: "var(--text)" }}>After Installation</h3>
          <ol style={{ color: "var(--text-muted)", lineHeight: 2, paddingLeft: 20 }}>
            <li>The setup wizard will launch automatically on first run</li>
            <li>Configure your accountability level and content blocking categories</li>
            <li>
              <a href="/login" style={{ color: "#c9a84c" }}>Create a web account</a> and
              add your device API key in the desktop app settings
            </li>
            <li>Have your accountability partner register and accept your invite on the dashboard</li>
            <li>Enable the browser extension for SmartWatch AI monitoring</li>
          </ol>
        </div>
      </main>

      <footer style={{
        padding: "32px 24px",
        textAlign: "center",
        color: "var(--text-light)",
        fontSize: "0.85em",
        borderTop: "1px solid var(--border)",
        marginTop: 48,
      }}>
        <p style={{ margin: 0 }}>Temperance &copy; {new Date().getFullYear()} &mdash; Free &amp; Open Source</p>
      </footer>
    </div>
  );
}
