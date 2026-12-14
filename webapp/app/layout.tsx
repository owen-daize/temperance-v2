import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Temperance",
  description: "Daily AI accountability and activity review for Linux, Windows, and Android",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: "/apple-touch-icon.png",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link
          href="https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;0,600;1,400&display=swap"
          rel="stylesheet"
        />
        <style dangerouslySetInnerHTML={{ __html: `
          :root {
            --bg: #f8f6f2;
            --bg-card: #ffffff;
            --bg-input: #ffffff;
            --text: #333333;
            --text-muted: #888888;
            --text-light: #aaaaaa;
            --border: #e8e0d0;
            --border-light: #f0f0f0;
            --accent: #1a1a2e;
            --accent-light: #16213e;
            --gold: #c9a84c;
            --hero-bg: linear-gradient(180deg, #1a1a2e 0%, #16213e 40%, #1a2540 100%);
            --hero-text: #ffffff;
            --hero-muted: rgba(255,255,255,0.65);
            --hero-subtle: rgba(255,255,255,0.45);
            --hero-border: rgba(255,255,255,0.08);
            --header-bg: linear-gradient(135deg, #1a1a2e, #16213e);
            --input-border: #dddddd;
            --shadow: rgba(0,0,0,0.08);
          }
          @media (prefers-color-scheme: dark) {
            :root {
              --bg: #0f0f14;
              --bg-card: #1a1a24;
              --bg-input: #22222e;
              --text: #e0ddd8;
              --text-muted: #999999;
              --text-light: #666666;
              --border: #2a2a36;
              --border-light: #222230;
              --accent: #c9a84c;
              --accent-light: #b8943e;
              --hero-bg: linear-gradient(180deg, #0f0f1a 0%, #1a1a2e 40%, #16213e 100%);
              --hero-text: #ffffff;
              --hero-muted: rgba(255,255,255,0.65);
              --hero-subtle: rgba(255,255,255,0.45);
              --hero-border: rgba(255,255,255,0.08);
              --header-bg: linear-gradient(135deg, #0a0a12, #111122);
              --input-border: #333344;
              --shadow: rgba(0,0,0,0.3);
            }
          }
          * { box-sizing: border-box; }
          body {
            margin: 0;
            font-family: 'EB Garamond', Georgia, serif;
            background: var(--bg);
            color: var(--text);
            min-height: 100vh;
          }
          a { color: var(--gold); }
          @media (max-width: 768px) {
            .feature-detail-grid {
              grid-template-columns: 1fr !important;
              gap: 8px !important;
            }
            .section-padding {
              padding-top: 56px !important;
              padding-bottom: 56px !important;
            }
            .card-padding {
              padding: 20px 16px !important;
            }
          }
          @media (max-width: 480px) {
            .site-nav {
              padding: 12px 16px !important;
            }
            .site-nav .nav-buttons {
              gap: 8px !important;
            }
          }
        `}} />
      </head>
      <body>
        {children}
      </body>
    </html>
  );
}
