#!/usr/bin/env python3
"""
Generate consistent Temperance brand assets across all platforms:
  - Canonical SVG (brand/temperance-logo.svg)
  - Webapp favicon, PWA/Push icons (webapp/app/icon.svg, webapp/public/*)
  - Desktop app icons (desktop/assets/temperance-{64,128,256}.png, temperance.ico, temperance.svg)
  - Chromium & Firefox extension icons (16, 48, 128)
  - Android adaptive launcher icons (ic_launcher_background.xml, ic_launcher_foreground.xml)

Design: "Equilibrium Horizon" — an open golden compass ring framing a poised
true-north chevron above a level balance beam and fulcrum dot on deep midnight navy.
"""

from __future__ import annotations

import math
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent


def _svg_content(with_bg: bool = True) -> str:
    bg = """  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#19233f"/>
      <stop offset="100%" stop-color="#0d1324"/>
    </linearGradient>
    <linearGradient id="goldGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ebd07d"/>
      <stop offset="55%" stop-color="#c9a84c"/>
      <stop offset="100%" stop-color="#b48d36"/>
    </linearGradient>
  </defs>
  <rect x="2" y="2" width="60" height="60" rx="14" fill="url(#bgGrad)"/>
  <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="13.25" fill="none" stroke="#c9a84c" stroke-opacity="0.30" stroke-width="1.5"/>""" if with_bg else """  <defs>
    <linearGradient id="goldGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ebd07d"/>
      <stop offset="55%" stop-color="#c9a84c"/>
      <stop offset="100%" stop-color="#b48d36"/>
    </linearGradient>
  </defs>"""

    # Arc center (32, 33), r = 18.5
    # Start angle -52 deg (upper right) -> sweep clockwise 284 deg -> end angle 232 deg (upper left)
    cx, cy, r = 32.0, 33.0, 18.5
    a1 = math.radians(-52.0)
    a2 = math.radians(232.0)
    x1, y1 = cx + r * math.cos(a1), cy + r * math.sin(a1)
    x2, y2 = cx + r * math.cos(a2), cy + r * math.sin(a2)

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
{bg}
  <!-- Open equilibrium halo arc -->
  <path d="M {x1:.2f} {y1:.2f} A {r:.1f} {r:.1f} 0 1 1 {x2:.2f} {y2:.2f}" stroke="url(#goldGrad)" stroke-width="3.2" stroke-linecap="round"/>
  <!-- True-north poised chevron -->
  <path d="M 23.5 31.5 L 32 16.2 L 40.5 31.5" stroke="url(#goldGrad)" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
  <!-- Level balance beam -->
  <line x1="21" y1="38.2" x2="43" y2="38.2" stroke="url(#goldGrad)" stroke-width="3.2" stroke-linecap="round"/>
  <!-- Fulcrum anchor point -->
  <circle cx="32" cy="44.8" r="2.5" fill="url(#goldGrad)"/>
</svg>
"""


def _draw_thick_polyline(
    draw: ImageDraw.ImageDraw,
    pts: list[tuple[float, float]],
    width: float,
    color: tuple[int, int, int, int],
) -> None:
    r = width / 2.0
    for i in range(len(pts) - 1):
        x0, y0 = pts[i]
        x1, y1 = pts[i + 1]
        dx, dy = x1 - x0, y1 - y0
        length = math.hypot(dx, dy)
        if length < 1e-6:
            continue
        nx, ny = -dy / length * r, dx / length * r
        poly = [
            (x0 + nx, y0 + ny),
            (x1 + nx, y1 + ny),
            (x1 - nx, y1 - ny),
            (x0 - nx, y0 - ny),
        ]
        draw.polygon(poly, fill=color)
    for x, y in pts:
        draw.ellipse((x - r, y - r, x + r, y + r), fill=color)


def render_png(size: int, with_bg: bool = True) -> Image.Image:
    """Render supersampled 4x antialiased PNG matching the canonical SVG geometry."""
    scale = 4
    w = size * scale
    s = w / 64.0
    img = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    if with_bg:
        # Vertical gradient background inside rounded squircle
        grad = Image.new("RGBA", (w, w), (0, 0, 0, 0))
        gdraw = ImageDraw.Draw(grad)
        top_c = (25, 35, 63)
        bot_c = (13, 19, 36)
        for y in range(w):
            t = y / max(1, w - 1)
            c = (
                int(top_c[0] + (bot_c[0] - top_c[0]) * t),
                int(top_c[1] + (bot_c[1] - top_c[1]) * t),
                int(top_c[2] + (bot_c[2] - top_c[2]) * t),
                255,
            )
            gdraw.line([(0, y), (w, y)], fill=c)

        mask = Image.new("L", (w, w), 0)
        mdraw = ImageDraw.Draw(mask)
        pad = 2.0 * s
        mdraw.rounded_rectangle(
            [pad, pad, w - pad, w - pad],
            radius=14.0 * s,
            fill=255,
        )
        img.paste(grad, (0, 0), mask)

        # Subtle gold inner rim
        rim = Image.new("RGBA", (w, w), (0, 0, 0, 0))
        rdraw = ImageDraw.Draw(rim)
        rpad = 2.75 * s
        rdraw.rounded_rectangle(
            [rpad, rpad, w - rpad, w - rpad],
            radius=13.25 * s,
            outline=(201, 168, 76, 82),
            width=max(2, int(round(1.5 * s))),
        )
        img = Image.alpha_composite(img, rim)
        draw = ImageDraw.Draw(img)

    # Gold layer rendered via alpha mask over a diagonal gold gradient
    sym_mask = Image.new("L", (w, w), 0)
    sdraw = ImageDraw.Draw(sym_mask)

    # 1. Open halo arc
    cx, cy, rad = 32.0 * s, 33.0 * s, 18.5 * s
    arc_pts = []
    steps = 120
    for i in range(steps + 1):
        deg = -52.0 + (284.0 * i / steps)
        rad_a = math.radians(deg)
        arc_pts.append((cx + rad * math.cos(rad_a), cy + rad * math.sin(rad_a)))
    _draw_thick_polyline(sdraw, arc_pts, 3.3 * s, 255)

    # 2. True-north chevron
    chev = [(23.5 * s, 31.5 * s), (32.0 * s, 16.2 * s), (40.5 * s, 31.5 * s)]
    _draw_thick_polyline(sdraw, chev, 3.5 * s, 255)

    # 3. Level equilibrium beam
    beam = [(21.0 * s, 38.2 * s), (43.0 * s, 38.2 * s)]
    _draw_thick_polyline(sdraw, beam, 3.3 * s, 255)

    # 4. Fulcrum dot
    fx, fy, fr = 32.0 * s, 44.8 * s, 2.55 * s
    sdraw.ellipse((fx - fr, fy - fr, fx + fr, fy + fr), fill=255)

    # Gold gradient fill
    gold = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    gpix = gold.load()
    c1 = (238, 211, 130)
    c2 = (186, 146, 56)
    for y in range(w):
        for x in range(w):
            t = min(1.0, max(0.0, (x + y) / (2.0 * w)))
            gpix[x, y] = (
                int(c1[0] + (c2[0] - c1[0]) * t),
                int(c1[1] + (c2[1] - c1[1]) * t),
                int(c1[2] + (c2[2] - c1[2]) * t),
                255,
            )

    gold_masked = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    gold_masked.paste(gold, (0, 0), sym_mask)
    img = Image.alpha_composite(img, gold_masked)

    return img.resize((size, size), Image.Resampling.LANCZOS)


def _android_foreground_xml() -> str:
    # Map 64x64 emblem cleanly into the 108x108 adaptive safe zone (scale 1.0, offset +22,+22)
    cx, cy, r = 54.0, 55.0, 18.5
    a1 = math.radians(-52.0)
    a2 = math.radians(232.0)
    x1, y1 = cx + r * math.cos(a1), cy + r * math.sin(a1)
    x2, y2 = cx + r * math.cos(a2), cy + r * math.sin(a2)
    return f"""<?xml version="1.0" encoding="utf-8"?>
<!-- Temperance Equilibrium Horizon emblem (centered inside 108dp adaptive safe zone). -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <!-- Open equilibrium halo arc -->
    <path
        android:pathData="M{x1:.2f},{y1:.2f} A{r:.1f},{r:.1f} 0 1,1 {x2:.2f},{y2:.2f}"
        android:strokeColor="#d8b85c"
        android:strokeWidth="3.3"
        android:strokeLineCap="round" />
    <!-- True-north poised chevron -->
    <path
        android:pathData="M45.5,53.5 L54.0,38.2 L62.5,53.5"
        android:strokeColor="#e2c36b"
        android:strokeWidth="3.5"
        android:strokeLineCap="round"
        android:strokeLineJoin="round" />
    <!-- Level balance beam -->
    <path
        android:pathData="M43.0,60.2 L65.0,60.2"
        android:strokeColor="#d8b85c"
        android:strokeWidth="3.3"
        android:strokeLineCap="round" />
    <!-- Fulcrum anchor point -->
    <path
        android:fillColor="#d8b85c"
        android:pathData="M54.0,64.2 A2.6,2.6 0 1,0 54.0,69.4 A2.6,2.6 0 1,0 54.0,64.2 Z" />
</vector>
"""


def _android_background_xml() -> str:
    return """<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#11182c"
        android:pathData="M0,0 L108,0 L108,108 L0,108 Z" />
</vector>
"""


def main() -> None:
    brand_dir = ROOT / "brand"
    brand_dir.mkdir(exist_ok=True)

    svg_full = _svg_content(with_bg=True)
    svg_mark = _svg_content(with_bg=False)

    (brand_dir / "temperance-logo.svg").write_text(svg_full, encoding="utf-8")
    (brand_dir / "temperance-mark.svg").write_text(svg_mark, encoding="utf-8")

    # Webapp icons
    web_app = ROOT / "webapp" / "app"
    web_pub = ROOT / "webapp" / "public"
    web_pub.mkdir(parents=True, exist_ok=True)
    (web_app / "icon.svg").write_text(svg_full, encoding="utf-8")
    (web_pub / "icon.svg").write_text(svg_full, encoding="utf-8")

    img_512 = render_png(512, with_bg=True)
    img_256 = render_png(256, with_bg=True)
    img_192 = render_png(192, with_bg=True)
    img_180 = render_png(180, with_bg=True)
    img_128 = render_png(128, with_bg=True)
    img_64 = render_png(64, with_bg=True)
    img_48 = render_png(48, with_bg=True)
    img_32 = render_png(32, with_bg=True)
    img_16 = render_png(16, with_bg=True)

    img_256.save(brand_dir / "temperance-256.png")
    img_192.save(web_pub / "icon-192.png")
    img_512.save(web_pub / "icon-512.png")
    img_180.save(web_pub / "apple-touch-icon.png")
    img_256.save(
        web_pub / "favicon.ico",
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48), (64, 64)],
    )

    # Desktop app assets
    desk_assets = ROOT / "desktop" / "assets"
    desk_assets.mkdir(parents=True, exist_ok=True)
    (desk_assets / "temperance.svg").write_text(svg_full, encoding="utf-8")
    img_64.save(desk_assets / "temperance-64.png")
    img_128.save(desk_assets / "temperance-128.png")
    img_256.save(desk_assets / "temperance-256.png")
    img_256.save(
        desk_assets / "temperance.ico",
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )

    # Browser extensions (Chromium & Firefox)
    for ext in ("extension-chromium", "extension-firefox"):
        ext_dir = ROOT / ext
        if ext_dir.exists():
            img_16.save(ext_dir / "icon16.png")
            img_48.save(ext_dir / "icon48.png")
            img_128.save(ext_dir / "icon128.png")

    # Android adaptive icon drawables
    android_drawable = ROOT / "android" / "app" / "src" / "main" / "res" / "drawable"
    if android_drawable.exists():
        (android_drawable / "ic_launcher_foreground.xml").write_text(
            _android_foreground_xml(), encoding="utf-8"
        )
        (android_drawable / "ic_launcher_background.xml").write_text(
            _android_background_xml(), encoding="utf-8"
        )

    print("Generated consistent Temperance brand assets across web, desktop, extensions, and Android.")


if __name__ == "__main__":
    main()
