"use client";

import { useRouter } from "next/navigation";
import { TemperanceLogo } from "@/components/TemperanceLogo";

export default function DominionPage() {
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
          <TemperanceLogo size={28} />
          <span style={{ fontSize: "1.2em", letterSpacing: "0.06em", fontWeight: 600 }}>Temperance</span>
        </div>
        <div className="nav-buttons" style={{ display: "flex", gap: 12 }}>
          <button onClick={() => router.push("/download")} style={{
            background: "rgba(201,168,76,0.15)",
            border: "1px solid rgba(201,168,76,0.4)",
            color: "white",
            padding: "8px 20px",
            borderRadius: 6,
            cursor: "pointer",
            fontFamily: "inherit",
            fontSize: "0.9em",
          }}>Downloads</button>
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
        {/* Hero */}
        <div style={{ textAlign: "center", marginBottom: 48 }}>
          <img
            src="/dominion-logo.png"
            alt="Dominion Launcher"
            style={{
              width: "min(320px, 80%)",
              height: "auto",
              marginBottom: 20,
              borderRadius: 16,
              filter: "drop-shadow(0 8px 24px rgba(0,0,0,0.3))",
            }}
          />
          <h1 style={{ fontSize: "2.6em", color: "var(--text)", marginBottom: 8, lineHeight: 1.2 }}>
            Dominion Launcher
          </h1>
          <p style={{
            color: "var(--text-muted)",
            fontSize: "1.2em",
            maxWidth: 560,
            margin: "0 auto",
            lineHeight: 1.6,
            fontStyle: "italic",
          }}>
            &ldquo;Then God said, &lsquo;Let us make man in our image, after our likeness.
            And let them have dominion&hellip;&rsquo;&rdquo;
            <span style={{ display: "block", marginTop: 4, fontSize: "0.85em", fontStyle: "normal" }}>
              &mdash; Genesis 1:26
            </span>
          </p>
        </div>

        {/* What is Dominion */}
        <div style={{
          background: "var(--bg-card)",
          borderRadius: 12,
          padding: "28px 24px",
          border: "1px solid var(--border)",
          marginBottom: 24,
        }}>
          <h2 style={{ margin: "0 0 16px", color: "var(--gold)", fontSize: "1.4em" }}>
            What is Dominion?
          </h2>
          <p style={{ color: "var(--text-muted)", lineHeight: 1.8, margin: "0 0 16px" }}>
            Dominion is a custom Android launcher designed to help you exercise godly
            stewardship over your phone. Where most launchers are built to maximize
            engagement and screen time, Dominion is built to minimize it &mdash; giving
            you only what you need and nothing that wastes your time.
          </p>
          <p style={{ color: "var(--text-muted)", lineHeight: 1.8, margin: 0 }}>
            The name reflects the biblical principle that man was given dominion over
            creation &mdash; including the tools we build. Your phone is a tool, not
            your master. Dominion helps you keep it that way.
          </p>
        </div>

        {/* Biblical reasoning */}
        <div style={{
          background: "var(--bg-card)",
          borderRadius: 12,
          padding: "28px 24px",
          border: "1px solid var(--border)",
          marginBottom: 24,
        }}>
          <h2 style={{ margin: "0 0 16px", color: "var(--gold)", fontSize: "1.4em" }}>
            Why a Christian Launcher?
          </h2>
          <div style={{ color: "var(--text-muted)", lineHeight: 1.8 }}>
            <p style={{ margin: "0 0 12px" }}>
              Scripture calls us to self-control, vigilance, and intentionality in how
              we spend our time:
            </p>
            <blockquote style={{
              borderLeft: "3px solid var(--gold)",
              paddingLeft: 16,
              margin: "0 0 12px",
              fontStyle: "italic",
            }}>
              &ldquo;Look carefully then how you walk, not as unwise but as wise, making
              the best use of the time, because the days are evil.&rdquo;
              <span style={{ display: "block", fontStyle: "normal", fontSize: "0.9em", marginTop: 4 }}>
                &mdash; Ephesians 5:15&ndash;16
              </span>
            </blockquote>
            <blockquote style={{
              borderLeft: "3px solid var(--gold)",
              paddingLeft: 16,
              margin: "0 0 12px",
              fontStyle: "italic",
            }}>
              &ldquo;All things are lawful for me, but not all things are helpful.
              All things are lawful for me, but I will not be dominated by anything.&rdquo;
              <span style={{ display: "block", fontStyle: "normal", fontSize: "0.9em", marginTop: 4 }}>
                &mdash; 1 Corinthians 6:12
              </span>
            </blockquote>
            <blockquote style={{
              borderLeft: "3px solid var(--gold)",
              paddingLeft: 16,
              margin: "0 0 16px",
              fontStyle: "italic",
            }}>
              &ldquo;Be sober-minded; be watchful. Your adversary the devil prowls around
              like a roaring lion, seeking someone to devour.&rdquo;
              <span style={{ display: "block", fontStyle: "normal", fontSize: "0.9em", marginTop: 4 }}>
                &mdash; 1 Peter 5:8
              </span>
            </blockquote>
            <p style={{ margin: 0 }}>
              The average person spends over 4 hours a day on their phone, much of it
              on apps designed to exploit attention and desire. Dominion is a practical
              tool for the believer who recognizes this and wants to exercise the
              self-discipline Scripture demands &mdash; not by sheer willpower alone,
              but by removing the occasion for temptation.
            </p>
          </div>
        </div>

        {/* Features */}
        <div style={{
          background: "var(--bg-card)",
          borderRadius: 12,
          padding: "28px 24px",
          border: "1px solid var(--border)",
          marginBottom: 24,
        }}>
          <h2 style={{ margin: "0 0 16px", color: "var(--gold)", fontSize: "1.4em" }}>
            Features
          </h2>
          <ul style={{ color: "var(--text-muted)", lineHeight: 2, paddingLeft: 20, margin: 0 }}>
            <li><strong style={{ color: "var(--text)" }}>AI App Curation</strong> &mdash; AI automatically identifies which apps to keep and which to remove during setup. Review and adjust before confirming. Option to uninstall banned apps.</li>
            <li><strong style={{ color: "var(--text)" }}>Screen Time Limits</strong> &mdash; Per-app and per-category daily limits with enforcement. Shopping, food delivery, AI tools, and browsers each get a 30-minute daily budget.</li>
            <li><strong style={{ color: "var(--text)" }}>Social Mode</strong> &mdash; Temporarily locks the phone down to calls and messages only &mdash; for meals, church, family time, or any moment that deserves your full presence.</li>
            <li><strong style={{ color: "var(--text)" }}>Hard Lock</strong> &mdash; Total phone lockdown for a set duration. No apps, no exceptions.</li>
            <li><strong style={{ color: "var(--text)" }}>Alarm System</strong> &mdash; Multiple alarms with math, tap, and timer challenges to actually get you out of bed. Built-in instrumental hymns as alarm sounds. Configurable wake-up checks that re-fire the alarm if you fall back asleep.</li>
            <li><strong style={{ color: "var(--text)" }}>Minimal Home Screen</strong> &mdash; Clock, date, up to 8 favorite apps as text. No widgets, no feeds, no visual noise. Daily scripture-inspired quote.</li>
            <li><strong style={{ color: "var(--text)" }}>Dutch Reformed Art Wallpapers</strong> &mdash; Curated selection of paintings from the Dutch Golden Age &mdash; landscapes, church interiors, still lifes &mdash; no depictions of saints or biblical figures.</li>
            <li><strong style={{ color: "var(--text)" }}>Uninstall Protection</strong> &mdash; Removing Dominion requires a password and challenge, or accountability partner approval. You stay in control of your commitment.</li>
            <li><strong style={{ color: "var(--text)" }}>Tamper Resistance</strong> &mdash; Locks as default launcher. Combined with Temperance and an accountability partner, switching launchers requires authorization.</li>
            <li><strong style={{ color: "var(--text)" }}>OTA Updates</strong> &mdash; Check for updates directly from settings. No Play Store required.</li>
          </ul>
        </div>

        {/* Works with Temperance */}
        <div style={{
          background: "var(--bg-card)",
          borderRadius: 12,
          padding: "28px 24px",
          border: "1px solid var(--border)",
          marginBottom: 24,
        }}>
          <h2 style={{ margin: "0 0 16px", color: "var(--gold)", fontSize: "1.4em" }}>
            Better Together with Temperance
          </h2>
          <p style={{ color: "var(--text-muted)", lineHeight: 1.8, margin: "0 0 16px" }}>
            Dominion works as a standalone launcher, but it is designed to pair with the
            Temperance content monitoring app for complete phone discipline:
          </p>
          <ul style={{ color: "var(--text-muted)", lineHeight: 2, paddingLeft: 20, margin: 0 }}>
            <li>Temperance monitors content with AI-powered classification across every app</li>
            <li>Dominion controls which apps you can access and for how long</li>
            <li>Together with an accountability partner, both apps become tamper-resistant</li>
            <li>One download, one setup, full coverage</li>
          </ul>
        </div>

        {/* Download */}
        <div style={{
          background: "var(--bg-card)",
          borderRadius: 12,
          padding: "28px 24px",
          border: "1px solid var(--border)",
          marginBottom: 24,
          textAlign: "center",
        }}>
          <h2 style={{ margin: "0 0 16px", color: "var(--gold)", fontSize: "1.4em" }}>
            Download
          </h2>
          <p style={{ color: "var(--text-muted)", marginBottom: 20, lineHeight: 1.6 }}>
            Dominion requires Android 8.0+ and is installed via APK sideloading.
            On Android 13+, you will need to enable &ldquo;Restricted Settings&rdquo;
            after installation.
          </p>
          <a
            href="/dominion-latest.apk"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              background: "linear-gradient(135deg, #c9a84c, #b8963a)",
              color: "#1a1a2e",
              padding: "14px 36px",
              borderRadius: 8,
              fontWeight: 600,
              fontSize: "1.1em",
              textDecoration: "none",
              fontFamily: "inherit",
            }}
          >
            &#11015; Download Dominion APK
          </a>
          <div style={{ marginTop: 16 }}>
            <a href="/download" style={{ color: "var(--gold)", fontSize: "0.95em" }}>
              Looking for Temperance instead? See all downloads &rarr;
            </a>
          </div>
        </div>

        {/* Installation */}
        <div style={{
          background: "var(--bg-card)",
          borderRadius: 12,
          padding: "28px 24px",
          border: "1px solid var(--border)",
        }}>
          <h3 style={{ margin: "0 0 16px", color: "var(--text)" }}>Installation</h3>
          <ol style={{ color: "var(--text-muted)", lineHeight: 2, paddingLeft: 20, margin: 0 }}>
            <li>Download the APK and install it (enable &ldquo;Install from unknown sources&rdquo; if prompted)</li>
            <li>On Android 13+: go to Settings &rarr; Apps &rarr; Dominion &rarr; menu &rarr; &ldquo;Allow restricted settings&rdquo;</li>
            <li>Open Dominion and complete the setup wizard</li>
            <li>The wizard will guide you through: choosing recommended apps, categorizing them, setting time limits, and granting permissions</li>
            <li>Set Dominion as your default launcher when prompted</li>
            <li>For maximum protection, pair with Temperance and an accountability partner</li>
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
