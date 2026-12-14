#!/usr/bin/env python3
"""
Generate consistent Temperance brand assets across all platforms:
  - Canonical SVG (brand/temperance-logo.svg)
  - Webapp favicon, PWA/Push icons (webapp/app/icon.svg, webapp/public/*)
  - Desktop app icons (desktop/assets/temperance-{64,128,256}.png, temperance.ico, temperance.svg)
  - Chromium & Firefox extension icons (16, 48, 128)
  - Android adaptive launcher icons (ic_launcher_background.xml, ic_launcher_foreground.xml)

Design: Minimalist geometric "T" monogram — two clean, balanced warm-gold strokes
separated by a crisp negative-space notch on deep midnight navy. Simple, sleek,
unmistakable at 16px and 512px, zero cross iconography.
"""

from __future__ import annotations

from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent


def _svg_content(with_bg: bool = True) -> str:
    bg = """  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#18223d"/>
      <stop offset="100%" stop-color="#0b1020"/>
    </linearGradient>
    <linearGradient id="goldGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f0d78c"/>
      <stop offset="55%" stop-color="#d4b254"/>
      <stop offset="100%" stop-color="#b99238"/>
    </linearGradient>
  </defs>
  <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#bgGrad)"/>
  <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="14.25" fill="none" stroke="#d4b254" stroke-opacity="0.28" stroke-width="1.5"/>""" if with_bg else """  <defs>
    <linearGradient id="goldGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f0d78c"/>
      <stop offset="55%" stop-color="#d4b254"/>
      <stop offset="100%" stop-color="#b99238"/>
    </linearGradient>
  </defs>"""

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
{bg}
  <!-- Sleek geometric T: balanced top bar + cleanly separated pillar -->
  <rect x="15" y="17" width="34" height="7.5" rx="3.75" fill="url(#goldGrad)"/>
  <rect x="28.25" y="29" width="7.5" height="20" rx="3.75" fill="url(#goldGrad)"/>
</svg>
"""


def render_png(size: int, with_bg: bool = True) -> Image.Image:
    """Render supersampled 4x antialiased PNG matching the canonical SVG geometry."""
    scale = 4
    w = size * scale
    s = w / 64.0
    img = Image.new("RGBA", (w, w), (0, 0, 0, 0))

    if with_bg:
        grad = Image.new("RGBA", (w, w), (0, 0, 0, 0))
        gdraw = ImageDraw.Draw(grad)
        top_c = (24, 34, 61)
        bot_c = (11, 16, 32)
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
        mdraw.rounded_rectangle([pad, pad, w - pad, w - pad], radius=15.0 * s, fill=255)
        img.paste(grad, (0, 0), mask)

        rim = Image.new("RGBA", (w, w), (0, 0, 0, 0))
        rdraw = ImageDraw.Draw(rim)
        rpad = 2.75 * s
        rdraw.rounded_rectangle(
            [rpad, rpad, w - rpad, w - rpad],
            radius=14.25 * s,
            outline=(212, 178, 84, 74),
            width=max(2, int(round(1.5 * s))),
        )
        img = Image.alpha_composite(img, rim)

    # Geometric T mask
    sym_mask = Image.new("L", (w, w), 0)
    sdraw = ImageDraw.Draw(sym_mask)

    # Top horizontal bar: x=15..49, y=17..24.5, rx=3.75
    sdraw.rounded_rectangle(
        [15.0 * s, 17.0 * s, 49.0 * s, 24.5 * s],
        radius=3.75 * s,
        fill=255,
    )
    # Separated vertical pillar: x=28.25..35.75, y=29..49, rx=3.75
    sdraw.rounded_rectangle(
        [28.25 * s, 29.0 * s, 35.75 * s, 49.0 * s],
        radius=3.75 * s,
        fill=255,
    )

    gold = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    gpix = gold.load()
    c1 = (240, 215, 140)
    c2 = (185, 146, 56)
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
    # Map 64x64 T mark into 108x108 adaptive safe zone (+22, +22 offset)
    return """<?xml version="1.0" encoding="utf-8"?>
<!-- Temperance sleek geometric T monogram (centered in 108dp adaptive safe zone). -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <!-- Top rounded bar -->
    <path
        android:fillColor="#e0c26c"
        android:pathData="M40.75,39 L67.25,39 A3.75,3.75 0 0,1 71,42.75 L71,42.75 A3.75,3.75 0 0,1 67.25,46.5 L40.75,46.5 A3.75,3.75 0 0,1 37,42.75 L37,42.75 A3.75,3.75 0 0,1 40.75,39 Z" />
    <!-- Separated vertical pillar -->
    <path
        android:fillColor="#d4b254"
        android:pathData="M54,51 A3.75,3.75 0 0,1 57.75,54.75 L57.75,67.25 A3.75,3.75 0 0,1 54,71 A3.75,3.75 0 0,1 50.25,67.25 L50.25,54.75 A3.75,3.75 0 0,1 54,51 Z" />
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
        android:fillColor="#10182b"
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

    print("Generated sleek minimal T Temperance brand assets across all platforms.")


if __name__ == "__main__":
    main()
