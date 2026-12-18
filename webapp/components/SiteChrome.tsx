import Link from "next/link";
import { TemperanceLogo } from "@/components/TemperanceLogo";

const REPO_URL = "https://github.com/owen-daize/temperance-v2";

export function SiteHeader({ isLoggedIn = false }: { isLoggedIn?: boolean }) {
  return (
    <header
      className="site-nav"
      style={{
        position: "sticky",
        top: 0,
        zIndex: 100,
        background: "rgba(13, 19, 36, 0.92)",
        backdropFilter: "blur(12px)",
        borderBottom: "1px solid var(--hero-border)",
        padding: "14px 28px",
      }}
    >
      <div
        style={{
          maxWidth: 1120,
          margin: "0 auto",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 14,
        }}
      >
        <Link
          href="/"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            color: "#ffffff",
            textDecoration: "none",
          }}
        >
          <TemperanceLogo size={30} />
          <span style={{ fontSize: "1.22em", letterSpacing: "0.06em", fontWeight: 600 }}>
            Temperance
          </span>
        </Link>

        <nav
          style={{
            display: "flex",
            alignItems: "center",
            gap: 20,
            flexWrap: "wrap",
            fontSize: "0.95em",
          }}
        >
          <Link href="/#how-it-works" style={navLink}>
            How It Works
          </Link>
          <Link href="/#strictness" style={navLink}>
            Strictness Guide
          </Link>
          <Link href="/download" style={navLink}>
            Download
          </Link>
          <Link href="/faq" style={navLink}>
            FAQ
          </Link>
          <Link href="/privacy" style={navLink}>
            Privacy
          </Link>
        </nav>

        <div className="nav-buttons" style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {isLoggedIn ? (
            <Link href="/dashboard" style={goldCta}>
              Open Dashboard &rarr;
            </Link>
          ) : (
            <>
              <Link href="/login" style={ghostCta}>
                Sign In
              </Link>
              <Link href="/login?mode=register" style={goldCta}>
                Get Started
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer
      style={{
        borderTop: "1px solid var(--border)",
        background: "var(--bg-card)",
        padding: "48px 24px 36px",
        color: "var(--text-muted)",
        fontSize: "0.94em",
      }}
    >
      <div
        style={{
          maxWidth: 1120,
          margin: "0 auto",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: 32,
          marginBottom: 32,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <TemperanceLogo size={26} />
            <strong style={{ color: "var(--text)", fontSize: "1.1em", letterSpacing: "0.04em" }}>
              Temperance
            </strong>
          </div>
          <p style={{ margin: 0, lineHeight: 1.6, fontSize: "0.92em" }}>
            Calm, honest daily AI accountability for Linux, Windows, and Android. Built for
            long-term self-control — not brittle walls.
          </p>
        </div>

        <div>
          <div style={footerHeading}>Product</div>
          <ul style={footerList}>
            <li><Link href="/" style={footerLink}>Home</Link></li>
            <li><Link href="/#strictness" style={footerLink}>Strictness Comparison</Link></li>
            <li><Link href="/download" style={footerLink}>Download Loggers</Link></li>
            <li><Link href="/dashboard" style={footerLink}>Dashboard</Link></li>
            <li><Link href="/faq" style={footerLink}>FAQ</Link></li>
          </ul>
        </div>

        <div>
          <div style={footerHeading}>Trust &amp; Legal</div>
          <ul style={footerList}>
            <li><Link href="/privacy" style={footerLink}>Privacy &amp; Data Policy</Link></li>
            <li><Link href="/terms" style={footerLink}>Terms of Service</Link></li>
            <li>
              <a href={REPO_URL} target="_blank" rel="noreferrer" style={footerLink}>
                Open-Source Code (GitHub)
              </a>
            </li>
            <li>
              <a href={`${REPO_URL}/blob/main/SELF_HOSTING.md`} target="_blank" rel="noreferrer" style={footerLink}>
                Self-Hosting Guide
              </a>
            </li>
          </ul>
        </div>

        <div>
          <div style={footerHeading}>Account</div>
          <ul style={footerList}>
            <li><Link href="/login" style={footerLink}>Sign In</Link></li>
            <li><Link href="/login?mode=register" style={footerLink}>Create Free Account</Link></li>
            <li><Link href="/invite" style={footerLink}>Partner Invites</Link></li>
            <li><Link href="/reset-password" style={footerLink}>Reset Password</Link></li>
          </ul>
        </div>
      </div>

      <div
        style={{
          maxWidth: 1120,
          margin: "0 auto",
          paddingTop: 20,
          borderTop: "1px solid var(--border-light)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
          fontSize: "0.85em",
        }}
      >
        <span>&copy; {new Date().getFullYear()} Temperance &mdash; MIT Open-Source Accountability</span>
        <span>Zero screenshots uploaded &middot; AES-256-GCM encrypted &middot; Auto-purged sent mail &middot; 48h raw log purge</span>
      </div>
    </footer>
  );
}

const navLink: React.CSSProperties = {
  color: "rgba(255,255,255,0.78)",
  textDecoration: "none",
  transition: "color 0.15s",
};

const ghostCta: React.CSSProperties = {
  padding: "7px 14px",
  borderRadius: 8,
  border: "1px solid rgba(255,255,255,0.22)",
  color: "#ffffff",
  textDecoration: "none",
  fontSize: "0.9em",
};

const goldCta: React.CSSProperties = {
  padding: "8px 16px",
  borderRadius: 8,
  background: "var(--gold)",
  color: "#12182b",
  fontWeight: 600,
  textDecoration: "none",
  fontSize: "0.9em",
};

const footerHeading: React.CSSProperties = {
  color: "var(--text)",
  fontWeight: 600,
  marginBottom: 10,
  fontSize: "0.92em",
  letterSpacing: "0.04em",
  textTransform: "uppercase",
};

const footerList: React.CSSProperties = {
  listStyle: "none",
  margin: 0,
  padding: 0,
  display: "flex",
  flexDirection: "column",
  gap: 7,
};

const footerLink: React.CSSProperties = {
  color: "var(--text-muted)",
  textDecoration: "none",
};
