"""
Temperance v2 — Sleek, Rounded, Lightweight Cross-Platform Desktop UI (Linux & Windows).

Uses pure Python tkinter + Pillow 2x supersampled rounded-rectangle rendering so
every card, button, badge, and tab switcher has crisp antialiased rounded corners
matching the Temperance website aesthetic — with zero heavyweight GUI frameworks.

Capabilities:
  - Sleek minimal "T" native app icon & dark midnight-navy + warm-gold rounded cards
  - 1-Click Browser Extension setup (auto-detects Chrome, Brave, Edge, Chromium, Firefox)
  - Sign in & link this device (`/api/auth/device-link`)
  - Live logging status, queued events, last sync & manual Sync Now
  - Run First-Time Device Readiness & Circumvention Audit (`/api/v2/audit`)
  - Manage App / Program Exemptions (`/api/v2/exemptions`, always notifies partner)
  - Prominent, always-visible Voluntary End / Resume Logging control bar
"""

from __future__ import annotations

import io
import os
import platform
import subprocess
import sys
import threading
import tkinter as tk
from datetime import datetime
from pathlib import Path
from tkinter import font as tkfont, ttk
from typing import Any, Callable
import webbrowser

import requests
from PIL import Image, ImageDraw

from desktop import (
    CLIENT_VERSION,
    audit_scanner,
    extension_installer,
    logger_daemon,
    service_manager,
    store,
)

DEFAULT_WEB_URL = "https://temperance-app.vercel.app"
IS_WINDOWS = sys.platform == "win32"
ASSETS_DIR = Path(__file__).resolve().parent / "assets"

# Website-matched midnight-navy & warm-gold palette
C_BG = "#0b1020"
C_HEADER = "#11182c"
C_CARD = "#141d34"
C_CARD_ALT = "#1a2542"
C_INPUT = "#0e1528"
C_BORDER = "#263456"
C_BORDER_SUBTLE = "#1e2a47"
C_GOLD = "#d4b254"
C_GOLD_HOVER = "#e4c66f"
C_GOLD_DIM = "#2a261b"
C_TEXT = "#f3f4f6"
C_TEXT_MUTED = "#9ba8c0"
C_TEXT_DIM = "#687792"
C_GREEN = "#22c55e"
C_GREEN_BG = "#0d2a20"
C_GREEN_BORDER = "#165c40"
C_RED = "#f87171"
C_RED_BG = "#2e141c"
C_RED_BTN = "#b91c1c"
C_RED_BTN_HOVER = "#dc2626"
C_AMBER = "#fbbf24"
C_AMBER_BG = "#2a2112"
C_AMBER_BORDER = "#5a421a"
C_BTN_SEC = "#1d2946"
C_BTN_SEC_HOVER = "#28385e"

FONT_FAMILY = "Segoe UI" if IS_WINDOWS else "DejaVu Sans"
FONT_MONO = "Consolas" if IS_WINDOWS else "DejaVu Sans Mono"

_SYSTEM_PROC_NOISE = {
    "systemd", "kthreadd", "kworker", "rcu_sched", "dbus-daemon", "init",
    "svchost.exe", "csrss.exe", "smss.exe", "lsass.exe", "services.exe",
    "wininit.exe", "winlogon.exe", "system", "registry", "idle",
    "dwm.exe", "conhost.exe", "fontdrvhost.exe", "sihost.exe", "runtimebroker.exe",
    "gnome-shell", "xorg", "xwayland", "pulseaudio", "pipewire", "wireplumber",
    "python", "python3", "bash", "sh", "zsh", "ps", "xdotool",
}


def _hex_to_rgba(hex_color: str, alpha: int = 255) -> tuple[int, int, int, int]:
    h = hex_color.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), alpha)


def _pil_to_tk(img: Image.Image) -> tk.PhotoImage:
    """Convert a Pillow Image to tk.PhotoImage without requiring PIL.ImageTk."""
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return tk.PhotoImage(data=buf.getvalue())


def _make_rounded_image(
    width: int,
    height: int,
    radius: int,
    fill: str,
    border: str | None,
    bg: str,
) -> tk.PhotoImage:
    """Render a 2x supersampled antialiased rounded rectangle PhotoImage."""
    w = max(8, width)
    h = max(8, height)
    scale = 2
    sw, sh, sr = w * scale, h * scale, min(radius * scale, (min(w, h) * scale) // 2)
    img = Image.new("RGBA", (sw, sh), _hex_to_rgba(bg))
    draw = ImageDraw.Draw(img)
    pad = scale
    draw.rounded_rectangle(
        [pad, pad, sw - pad - 1, sh - pad - 1],
        radius=sr,
        fill=_hex_to_rgba(fill),
        outline=_hex_to_rgba(border) if border else None,
        width=scale if border else 0,
    )
    out = img.resize((w, h), Image.Resampling.LANCZOS)
    return _pil_to_tk(out)


class RoundedCard(tk.Canvas):
    """Website-style smooth rounded container card with antialiased border."""

    def __init__(
        self,
        parent: tk.Misc,
        *,
        fill: str = C_CARD,
        border: str = C_BORDER,
        parent_bg: str = C_BG,
        radius: int = 14,
        padx: int = 16,
        pady: int = 14,
    ) -> None:
        super().__init__(
            parent,
            bg=parent_bg,
            highlightthickness=0,
            bd=0,
        )
        self._fill = fill
        self._border = border
        self._parent_bg = parent_bg
        self._radius = radius
        self._padx = padx
        self._pady = pady
        self._bg_img: tk.PhotoImage | None = None
        self._bg_item: int | None = None
        self._last_size = (0, 0)

        self.inner = tk.Frame(self, bg=fill)
        self._win_item = self.create_window(padx, pady, window=self.inner, anchor="nw")

        self.inner.bind("<Configure>", self._sync_from_inner)
        self.bind("<Configure>", self._on_canvas_configure)

    def _sync_from_inner(self, _e: tk.Event) -> None:
        req_h = self.inner.winfo_reqheight() + self._pady * 2
        if abs(self.winfo_reqheight() - req_h) > 1:
            self.configure(height=req_h)
        w = self.winfo_width()
        if w > 10:
            self._redraw(w, req_h)

    def _on_canvas_configure(self, e: tk.Event) -> None:
        w = max(20, e.width)
        inner_w = max(10, w - self._padx * 2)
        self.itemconfigure(self._win_item, width=inner_w)
        req_h = max(e.height, self.inner.winfo_reqheight() + self._pady * 2)
        if abs(self.winfo_reqheight() - req_h) > 1:
            self.configure(height=req_h)
        self._redraw(w, req_h)

    def _redraw(self, w: int, h: int) -> None:
        if (w, h) == self._last_size or w < 10 or h < 10:
            return
        self._last_size = (w, h)
        self._bg_img = _make_rounded_image(w, h, self._radius, self._fill, self._border, self._parent_bg)
        if self._bg_item is None:
            self._bg_item = self.create_image(0, 0, image=self._bg_img, anchor="nw")
            self.tag_lower(self._bg_item)
        else:
            self.itemconfigure(self._bg_item, image=self._bg_img)


class RoundedButton(tk.Canvas):
    """Crisp 2x antialiased rounded button with smooth hover and disabled states."""

    def __init__(
        self,
        parent: tk.Misc,
        text: str,
        command: Callable[[], None],
        *,
        bg: str = C_BTN_SEC,
        hover_bg: str = C_BTN_SEC_HOVER,
        fg: str = C_TEXT,
        border: str | None = None,
        parent_bg: str = C_CARD,
        radius: int = 9,
        height: int = 36,
        width: int | None = None,
        padx: int = 16,
        font: tuple[Any, ...] = (FONT_FAMILY, 9, "bold"),
    ) -> None:
        self._text = text
        self._command = command
        self._bg = bg
        self._hover_bg = hover_bg
        self._fg = fg
        self._border = border
        self._parent_bg = parent_bg
        self._radius = radius
        self._height = height
        self._font = font
        self._disabled = False
        self._hovered = False
        self._img: tk.PhotoImage | None = None

        # Measure exact rendered pixel width using Tk's font metrics so text is never tight
        measured = tkfont.Font(font=font).measure(text)
        if width is None:
            est = max(84, measured + padx * 2 + 8)
        else:
            est = max(width, measured + 30)

        super().__init__(
            parent,
            width=est,
            height=height,
            bg=parent_bg,
            highlightthickness=0,
            bd=0,
            cursor="hand2",
        )
        self._fixed_width = width
        self._img_item = self.create_image(0, 0, anchor="nw")
        self._txt_item = self.create_text(
            est // 2, height // 2, text=text, fill=fg, font=font
        )

        self.bind("<Configure>", lambda _e: self._draw())
        self.bind("<Enter>", self._on_enter)
        self.bind("<Leave>", self._on_leave)
        self.bind("<Button-1>", self._on_click)
        self._draw()

    def _draw(self) -> None:
        w = max(self.winfo_width(), int(self.cget("width")))
        h = self._height
        fill = C_CARD_ALT if self._disabled else (self._hover_bg if self._hovered else self._bg)
        fg = C_TEXT_DIM if self._disabled else self._fg
        self._img = _make_rounded_image(w, h, self._radius, fill, self._border, self._parent_bg)
        self.itemconfigure(self._img_item, image=self._img)
        self.coords(self._txt_item, w // 2, h // 2)
        self.itemconfigure(self._txt_item, text=self._text, fill=fg)

    def _on_enter(self, _e: tk.Event) -> None:
        if not self._disabled:
            self._hovered = True
            self._draw()

    def _on_leave(self, _e: tk.Event) -> None:
        self._hovered = False
        self._draw()

    def _on_click(self, _e: tk.Event) -> None:
        if not self._disabled and self._command:
            self._command()

    def set_disabled(self, disabled: bool) -> None:
        self._disabled = disabled
        self.configure(cursor="" if disabled else "hand2")
        self._draw()

    def set_style(
        self,
        *,
        text: str | None = None,
        bg: str | None = None,
        hover_bg: str | None = None,
        fg: str | None = None,
        border: str | None = None,
    ) -> None:
        if text is not None:
            self._text = text
            measured = tkfont.Font(font=self._font).measure(text)
            new_w = max(self._fixed_width or 84, measured + 34)
            self.configure(width=new_w)
        if bg is not None:
            self._bg = bg
        if hover_bg is not None:
            self._hover_bg = hover_bg
        if fg is not None:
            self._fg = fg
        if border is not None:
            self._border = border
        self._draw()


class RoundedPill(tk.Canvas):
    """Smooth rounded status pill badge."""

    def __init__(
        self,
        parent: tk.Misc,
        text: str,
        *,
        bg: str = C_GREEN_BG,
        fg: str = C_GREEN,
        border: str | None = C_GREEN_BORDER,
        parent_bg: str = C_HEADER,
        height: int = 28,
        font: tuple[Any, ...] = (FONT_FAMILY, 8, "bold"),
    ) -> None:
        self._text = text
        self._bg = bg
        self._fg = fg
        self._border = border
        self._parent_bg = parent_bg
        self._height = height
        self._font = font
        self._img: tk.PhotoImage | None = None

        w = max(56, tkfont.Font(font=font).measure(text) + 26)
        super().__init__(
            parent,
            width=w,
            height=height,
            bg=parent_bg,
            highlightthickness=0,
            bd=0,
        )
        self._img_item = self.create_image(0, 0, anchor="nw")
        self._txt_item = self.create_text(w // 2, height // 2, text=text, fill=fg, font=font)
        self._draw()

    def _draw(self) -> None:
        w = max(56, tkfont.Font(font=self._font).measure(self._text) + 26)
        h = self._height
        self.configure(width=w, height=h)
        self._img = _make_rounded_image(w, h, h // 2, self._bg, self._border, self._parent_bg)
        self.itemconfigure(self._img_item, image=self._img)
        self.coords(self._txt_item, w // 2, h // 2)
        self.itemconfigure(self._txt_item, text=self._text, fill=self._fg)

    def update_pill(self, text: str, bg: str, fg: str, border: str | None = None) -> None:
        self._text = text
        self._bg = bg
        self._fg = fg
        self._border = border
        self._draw()


class DarkModal(tk.Toplevel):
    """Consistent dark-themed modal dialog."""

    def __init__(self, parent: tk.Tk, title: str, width: int = 440) -> None:
        super().__init__(parent)
        self.title(title)
        self.configure(bg=C_BG)
        self.resizable(False, False)
        self.transient(parent)

        self.body = tk.Frame(self, bg=C_BG, padx=24, pady=22)
        self.body.pack(fill="both", expand=True)
        self.after(20, lambda: self._center_and_grab(parent, width))

    def _center_and_grab(self, parent: tk.Tk, width: int) -> None:
        if not self.winfo_exists():
            return
        self.update_idletasks()
        h = max(self.winfo_reqheight(), 200)
        px = parent.winfo_rootx() + (parent.winfo_width() - width) // 2
        py = parent.winfo_rooty() + (parent.winfo_height() - h) // 2
        self.geometry(f"{width}x{h}+{max(40, px)}+{max(40, py)}")
        self.deiconify()
        self.lift()
        self._safe_grab()

    def _safe_grab(self, retries: int = 4) -> None:
        if not self.winfo_exists():
            return
        try:
            if self.winfo_viewable():
                self.grab_set()
                self.focus_set()
            elif retries > 0:
                self.after(40, lambda: self._safe_grab(retries - 1))
        except tk.TclError:
            if retries > 0:
                self.after(40, lambda: self._safe_grab(retries - 1))


def _list_running_user_apps() -> list[str]:
    found: set[str] = set()
    try:
        if IS_WINDOWS:
            out = subprocess.run(
                ["tasklist", "/FO", "CSV", "/NH"],
                capture_output=True, text=True, timeout=4,
                creationflags=subprocess.CREATE_NO_WINDOW,
            ).stdout
            for line in out.splitlines():
                parts = line.strip().split('","')
                if not parts:
                    continue
                name = parts[0].strip('"').strip()
                if name and name.lower() not in _SYSTEM_PROC_NOISE:
                    found.add(name)
        else:
            uid = str(os.getuid())
            out = subprocess.run(
                ["ps", "-u", uid, "-o", "comm=", "--no-headers"],
                capture_output=True, text=True, timeout=4,
            ).stdout
            for line in out.splitlines():
                name = line.strip()
                if (
                    name
                    and not name.startswith(("kworker", "gvfs", "xdg-", "at-spi", "ibus", "gsd-"))
                    and name.lower() not in _SYSTEM_PROC_NOISE
                ):
                    found.add(name)
    except Exception:
        pass
    return sorted(found, key=lambda s: s.lower())


class TemperanceV2App:
    def __init__(self, root: tk.Tk) -> None:
        self.root = root
        self.root.title("Temperance")
        self.root.configure(bg=C_BG)
        self.root.geometry("660x760")
        self.root.minsize(620, 720)

        self._icon_refs: list[Any] = []
        self._active_tab = "overview"
        self._exemptions: list[dict[str, Any]] = []
        self._browsers = extension_installer.detect_installed_browsers()

        self._apply_window_icon()
        self._configure_ttk_theme()
        store.init_db()
        self._exemptions = store.get_exempt_apps()

        self._build_ui()
        self._refresh_status()
        self.root.after(6000, self._poll_loop)

        if store.get_setting("web_api_key", ""):
            threading.Thread(target=self._bg_sync_exemptions, daemon=True).start()
            if not logger_daemon.is_logging_stopped_by_user():
                threading.Thread(target=self._bg_ensure_daemon_service, daemon=True).start()

    def _poll_loop(self) -> None:
        self._refresh_status()
        self.root.after(6000, self._poll_loop)

    def _bg_ensure_daemon_service(self) -> None:
        res = service_manager.ensure_daemon_service_running()
        def _done() -> None:
            if res.get("ok"):
                self._log(f"Background logger service active & autostart enabled ({res.get('mode', 'service')}).")
            else:
                self._log(f"Warning: could not enable background autostart service: {res.get('error', 'unknown')}")
            self._refresh_status()
        self.root.after(0, _done)

    def _apply_window_icon(self) -> None:
        try:
            ico_path = ASSETS_DIR / "temperance.ico"
            png_path = ASSETS_DIR / "temperance-256.png"
            if IS_WINDOWS and ico_path.exists():
                self.root.iconbitmap(default=str(ico_path))
            if png_path.exists():
                photo = tk.PhotoImage(file=str(png_path))
                self.root.iconphoto(True, photo)
                self._icon_refs.append(photo)
        except Exception:
            pass

    def _load_logo_photo(self, size: int = 38) -> Any | None:
        png_path = ASSETS_DIR / "temperance-128.png"
        if not png_path.exists():
            return None
        try:
            img = Image.open(png_path).convert("RGBA").resize(
                (size, size), Image.Resampling.LANCZOS
            )
            photo = _pil_to_tk(img)
            self._icon_refs.append(photo)
            return photo
        except Exception:
            return None

    def _configure_ttk_theme(self) -> None:
        style = ttk.Style(self.root)
        try:
            style.theme_use("clam")
        except Exception:
            pass
        style.configure(
            "Dark.TCombobox",
            fieldbackground=C_INPUT,
            background=C_CARD_ALT,
            foreground=C_TEXT,
            arrowcolor=C_GOLD,
            bordercolor=C_BORDER,
            lightcolor=C_BORDER,
            darkcolor=C_BORDER,
            padding=6,
        )
        style.map(
            "Dark.TCombobox",
            fieldbackground=[("readonly", C_INPUT)],
            foreground=[("readonly", C_TEXT)],
            selectbackground=[("readonly", C_CARD_ALT)],
            selectforeground=[("readonly", C_TEXT)],
        )
        style.configure(
            "Dark.Vertical.TScrollbar",
            background=C_CARD_ALT,
            troughcolor=C_BG,
            bordercolor=C_BG,
            arrowcolor=C_TEXT_DIM,
        )

    # ── Main Layout ──────────────────────────────────────────────────────────

    def _build_ui(self) -> None:
        # 1. Website-style Top Header Bar
        header = tk.Frame(self.root, bg=C_HEADER, padx=22, pady=15)
        header.pack(side="top", fill="x")
        tk.Frame(self.root, bg=C_BORDER, height=1).pack(side="top", fill="x")

        brand_left = tk.Frame(header, bg=C_HEADER)
        brand_left.pack(side="left")

        logo = self._load_logo_photo(38)
        if logo is not None:
            tk.Label(brand_left, image=logo, bg=C_HEADER).pack(side="left", padx=(0, 12))

        title_col = tk.Frame(brand_left, bg=C_HEADER)
        title_col.pack(side="left")

        title_row = tk.Frame(title_col, bg=C_HEADER)
        title_row.pack(anchor="w")
        tk.Label(
            title_row,
            text="Temperance",
            bg=C_HEADER,
            fg=C_TEXT,
            font=(FONT_FAMILY, 14, "bold"),
        ).pack(side="left")
        RoundedPill(
            title_row,
            f"v{CLIENT_VERSION}",
            bg=C_GOLD_DIM,
            fg=C_GOLD,
            border="#4b3f22",
            parent_bg=C_HEADER,
            height=20,
            font=(FONT_FAMILY, 7, "bold"),
        ).pack(side="left", padx=(8, 0))

        tk.Label(
            title_col,
            text="Daily AI Accountability Logger",
            bg=C_HEADER,
            fg=C_TEXT_MUTED,
            font=(FONT_FAMILY, 8),
        ).pack(anchor="w")

        self.status_pill = RoundedPill(
            header,
            "● Active Logging",
            bg=C_GREEN_BG,
            fg=C_GREEN,
            border=C_GREEN_BORDER,
            parent_bg=C_HEADER,
        )
        self.status_pill.pack(side="right", anchor="center")

        # 2. Pinned Bottom Accountability Control Bar (ALWAYS VISIBLE & NEVER SQUISHED!)
        footer_border = tk.Frame(self.root, bg=C_BORDER, height=1)
        footer_border.pack(side="bottom", fill="x")
        footer = tk.Frame(self.root, bg=C_HEADER, padx=22, pady=14)
        footer.pack(side="bottom", fill="x")

        # Pack button RIGHT first so it ALWAYS gets its full width before text takes remainder
        self.stop_btn = RoundedButton(
            footer,
            "End Logging",
            self._toggle_logging,
            bg=C_RED_BTN,
            hover_bg=C_RED_BTN_HOVER,
            fg="#ffffff",
            parent_bg=C_HEADER,
            width=154,
            height=38,
            radius=10,
        )
        self.stop_btn.pack(side="right", padx=(14, 0))

        ctrl_text = tk.Frame(footer, bg=C_HEADER)
        ctrl_text.pack(side="left", fill="x", expand=True)
        tk.Label(
            ctrl_text,
            text="Voluntary Accountability Control",
            bg=C_HEADER,
            fg=C_TEXT,
            font=(FONT_FAMILY, 9, "bold"),
        ).pack(anchor="w")
        tk.Label(
            ctrl_text,
            text="You can pause logging anytime — your partner is alerted immediately.",
            bg=C_HEADER,
            fg=C_TEXT_MUTED,
            font=(FONT_FAMILY, 8),
            wraplength=410,
            justify="left",
        ).pack(anchor="w", pady=(2, 0))

        # 3. Rounded Segmented Tab Bar
        nav_wrap = tk.Frame(self.root, bg=C_BG, padx=22, pady=14)
        nav_wrap.pack(side="top", fill="x")

        tabs_left = tk.Frame(nav_wrap, bg=C_BG)
        tabs_left.pack(side="left")

        self.tab_overview_btn = RoundedButton(
            tabs_left,
            "Overview",
            lambda: self._switch_tab("overview"),
            bg=C_GOLD,
            hover_bg=C_GOLD_HOVER,
            fg=C_BG,
            parent_bg=C_BG,
            width=110,
            height=34,
            radius=10,
        )
        self.tab_overview_btn.pack(side="left", padx=(0, 8))

        self.tab_exempt_btn = RoundedButton(
            tabs_left,
            "Exempt Apps (0)",
            lambda: self._switch_tab("exemptions"),
            bg=C_CARD,
            hover_bg=C_CARD_ALT,
            fg=C_TEXT_MUTED,
            border=C_BORDER,
            parent_bg=C_BG,
            width=150,
            height=34,
            radius=10,
        )
        self.tab_exempt_btn.pack(side="left")

        RoundedButton(
            nav_wrap,
            "Web Dashboard ↗",
            self._open_dashboard,
            bg=C_CARD,
            hover_bg=C_CARD_ALT,
            fg=C_GOLD,
            border=C_BORDER,
            parent_bg=C_BG,
            width=146,
            height=34,
            radius=10,
        ).pack(side="right")

        # 4. Main Content Area (fills between nav and pinned bottom bar)
        self.content_area = tk.Frame(self.root, bg=C_BG, padx=22)
        self.content_area.pack(side="top", fill="both", expand=True, pady=(0, 12))

        self.overview_frame = tk.Frame(self.content_area, bg=C_BG)
        self.exempt_frame = tk.Frame(self.content_area, bg=C_BG)

        self._build_overview_tab()
        self._build_exemptions_tab()
        self._switch_tab("overview")

    def _switch_tab(self, tab: str) -> None:
        self._active_tab = tab
        if tab == "overview":
            self.exempt_frame.pack_forget()
            self.overview_frame.pack(fill="both", expand=True)
            self.tab_overview_btn.set_style(bg=C_GOLD, hover_bg=C_GOLD_HOVER, fg=C_BG, border=C_GOLD)
            self.tab_exempt_btn.set_style(bg=C_CARD, hover_bg=C_CARD_ALT, fg=C_TEXT_MUTED, border=C_BORDER)
        else:
            self.overview_frame.pack_forget()
            self.exempt_frame.pack(fill="both", expand=True)
            self.tab_overview_btn.set_style(bg=C_CARD, hover_bg=C_CARD_ALT, fg=C_TEXT_MUTED, border=C_BORDER)
            self.tab_exempt_btn.set_style(bg=C_GOLD, hover_bg=C_GOLD_HOVER, fg=C_BG, border=C_GOLD)
            self._refresh_running_apps_dropdown()
            self._render_exemptions_list()

    # ── Overview Tab ─────────────────────────────────────────────────────────

    def _build_overview_tab(self) -> None:
        # KPI Row (3 crisp rounded tiles)
        kpi_row = tk.Frame(self.overview_frame, bg=C_BG)
        kpi_row.pack(fill="x", pady=(0, 12))
        for col in range(3):
            kpi_row.columnconfigure(col, weight=1, uniform="kpi")

        self.kpi_link_val = self._make_kpi_tile(kpi_row, 0, "ACCOUNT LINK", "Checking…")
        self.kpi_queue_val = self._make_kpi_tile(kpi_row, 1, "QUEUED EVENTS", "0")
        self.kpi_sync_val = self._make_kpi_tile(kpi_row, 2, "LAST SYNC", "Never")

        # Device & Account Link Card
        dev_card = RoundedCard(self.overview_frame, radius=14, padx=18, pady=14)
        dev_card.pack(fill="x", pady=(0, 12))
        d = dev_card.inner

        top_row = tk.Frame(d, bg=C_CARD)
        top_row.pack(fill="x")
        self.device_title_lbl = tk.Label(
            top_row, text=platform.node(), bg=C_CARD, fg=C_TEXT, font=(FONT_FAMILY, 11, "bold")
        )
        self.device_title_lbl.pack(side="left")
        RoundedPill(
            top_row,
            "Windows" if IS_WINDOWS else "Linux",
            bg=C_CARD_ALT,
            fg=C_TEXT_MUTED,
            border=C_BORDER,
            parent_bg=C_CARD,
            height=22,
            font=(FONT_FAMILY, 8, "bold"),
        ).pack(side="right")

        tk.Label(
            d,
            text="Quietly logs activity for your single daily AI review. Zero real-time interruptions.",
            bg=C_CARD,
            fg=C_TEXT_MUTED,
            font=(FONT_FAMILY, 8),
        ).pack(anchor="w", pady=(3, 12))

        btn_row = tk.Frame(d, bg=C_CARD)
        btn_row.pack(fill="x")

        self.link_btn = RoundedButton(
            btn_row,
            "Sign In / Create Account",
            self._open_link_modal,
            bg=C_GOLD,
            hover_bg=C_GOLD_HOVER,
            fg=C_BG,
            parent_bg=C_CARD,
            width=192,
            height=36,
        )
        self.link_btn.pack(side="left", padx=(0, 8))

        self.sync_btn = RoundedButton(
            btn_row,
            "Sync Now",
            self._sync_now,
            bg=C_BTN_SEC,
            hover_bg=C_BTN_SEC_HOVER,
            fg=C_TEXT,
            border=C_BORDER,
            parent_bg=C_CARD,
            width=105,
            height=36,
        )
        self.sync_btn.pack(side="left", padx=(0, 8))

        self.audit_btn = RoundedButton(
            btn_row,
            "Readiness Audit",
            self._run_audit,
            bg=C_BTN_SEC,
            hover_bg=C_BTN_SEC_HOVER,
            fg=C_TEXT,
            border=C_BORDER,
            parent_bg=C_CARD,
            width=136,
            height=36,
        )
        self.audit_btn.pack(side="left")

        # 1-Click Browser Extension Card
        ext_card = RoundedCard(self.overview_frame, radius=14, padx=18, pady=14)
        ext_card.pack(fill="x", pady=(0, 12))
        ex = ext_card.inner

        ext_hdr = tk.Frame(ex, bg=C_CARD)
        ext_hdr.pack(fill="x")
        tk.Label(
            ext_hdr,
            text="Browser Logging Extension",
            bg=C_CARD,
            fg=C_TEXT,
            font=(FONT_FAMILY, 10, "bold"),
        ).pack(side="left")

        self.ext_status_lbl = tk.Label(
            ext_hdr,
            text="Checking…",
            bg=C_CARD,
            fg=C_TEXT_MUTED,
            font=(FONT_FAMILY, 8, "bold"),
        )
        self.ext_status_lbl.pack(side="right")

        self.ext_installed_lbl = tk.Label(
            ex,
            text="",
            bg=C_CARD,
            fg=C_TEXT_MUTED,
            font=(FONT_FAMILY, 8),
        )
        self.ext_installed_lbl.pack(anchor="w", pady=(3, 10))

        self.ext_btns = tk.Frame(ex, bg=C_CARD)
        self.ext_btns.pack(fill="x")
        self._rebuild_browser_buttons()

        self.ext_hint_lbl = tk.Label(
            ex,
            text="",
            bg=C_CARD,
            fg=C_GREEN,
            font=(FONT_FAMILY, 8),
            wraplength=560,
            justify="left",
        )
        # Packed dynamically only when a message is shown so card height stays crisp

        # Activity Log Card
        log_card = RoundedCard(self.overview_frame, radius=14, padx=16, pady=12)
        log_card.pack(fill="both", expand=True)
        lc = log_card.inner

        tk.Label(
            lc,
            text="ACTIVITY LOG",
            bg=C_CARD,
            fg=C_TEXT_DIM,
            font=(FONT_FAMILY, 8, "bold"),
        ).pack(anchor="w", pady=(0, 6))

        self.log_text = tk.Text(
            lc,
            bg=C_INPUT,
            fg=C_TEXT_MUTED,
            insertbackground=C_GOLD,
            relief="flat",
            highlightthickness=1,
            highlightbackground=C_BORDER_SUBTLE,
            font=(FONT_MONO, 8),
            state="disabled",
            wrap="word",
            padx=10,
            pady=8,
            height=4,
        )
        self.log_text.pack(fill="both", expand=True)
        self._log("Temperance ready. Daily reports & AI settings live on your web dashboard.")

    def _make_kpi_tile(self, parent: tk.Frame, col: int, label: str, value: str) -> tk.Label:
        padx = (0, 6) if col == 0 else ((6, 0) if col == 2 else (3, 3))
        card = RoundedCard(parent, radius=13, padx=14, pady=11)
        card.grid(row=0, column=col, sticky="nsew", padx=padx)
        tk.Label(
            card.inner,
            text=label,
            bg=C_CARD,
            fg=C_TEXT_DIM,
            font=(FONT_FAMILY, 7, "bold"),
        ).pack(anchor="w")
        val_lbl = tk.Label(
            card.inner,
            text=value,
            bg=C_CARD,
            fg=C_TEXT,
            font=(FONT_FAMILY, 11, "bold"),
        )
        val_lbl.pack(anchor="w", pady=(3, 0))
        return val_lbl

    # ── Exempt Apps Tab ──────────────────────────────────────────────────────

    def _build_exemptions_tab(self) -> None:
        banner = RoundedCard(
            self.exempt_frame,
            fill=C_AMBER_BG,
            border=C_AMBER_BORDER,
            radius=13,
            padx=16,
            pady=11,
        )
        banner.pack(fill="x", pady=(0, 12))
        tk.Label(
            banner.inner,
            text="Partner Notification Active",
            bg=C_AMBER_BG,
            fg=C_AMBER,
            font=(FONT_FAMILY, 9, "bold"),
        ).pack(anchor="w")
        tk.Label(
            banner.inner,
            text="Exempted apps skip window titles and on-device OCR. Adding or removing any exemption immediately notifies your accountability partner.",
            bg=C_AMBER_BG,
            fg="#e4d0a1",
            font=(FONT_FAMILY, 8),
            wraplength=540,
            justify="left",
        ).pack(anchor="w", pady=(2, 0))

        add_card = RoundedCard(self.exempt_frame, radius=14, padx=18, pady=14)
        add_card.pack(fill="x", pady=(0, 12))
        ac = add_card.inner

        tk.Label(
            ac,
            text="Add App / Program Exemption",
            bg=C_CARD,
            fg=C_TEXT,
            font=(FONT_FAMILY, 10, "bold"),
        ).pack(anchor="w", pady=(0, 8))

        pick_row = tk.Frame(ac, bg=C_CARD)
        pick_row.pack(fill="x", pady=(0, 8))
        tk.Label(
            pick_row,
            text="Pick running app:",
            bg=C_CARD,
            fg=C_TEXT_MUTED,
            font=(FONT_FAMILY, 8),
        ).pack(side="left", padx=(0, 8))

        self.running_var = tk.StringVar()
        self.running_combo = ttk.Combobox(
            pick_row,
            textvariable=self.running_var,
            state="readonly",
            style="Dark.TCombobox",
            width=30,
        )
        self.running_combo.pack(side="left", fill="x", expand=True)
        self.running_combo.bind("<<ComboboxSelected>>", self._on_pick_running_app)

        RoundedButton(
            pick_row,
            "↻",
            self._refresh_running_apps_dropdown,
            bg=C_BTN_SEC,
            hover_bg=C_BTN_SEC_HOVER,
            fg=C_TEXT,
            border=C_BORDER,
            parent_bg=C_CARD,
            width=36,
            height=30,
            radius=8,
        ).pack(side="left", padx=(6, 0))

        inputs_row = tk.Frame(ac, bg=C_CARD)
        inputs_row.pack(fill="x", pady=(0, 10))
        inputs_row.columnconfigure(0, weight=1)
        inputs_row.columnconfigure(1, weight=1)

        col1 = tk.Frame(inputs_row, bg=C_CARD)
        col1.grid(row=0, column=0, sticky="ew", padx=(0, 6))
        tk.Label(col1, text="Process / App Name", bg=C_CARD, fg=C_TEXT_MUTED, font=(FONT_FAMILY, 8)).pack(anchor="w")
        self.exempt_app_entry = tk.Entry(
            col1, bg=C_INPUT, fg=C_TEXT, insertbackground=C_GOLD, relief="flat",
            highlightthickness=1, highlightbackground=C_BORDER, highlightcolor=C_GOLD,
            font=(FONT_FAMILY, 9),
        )
        self.exempt_app_entry.pack(fill="x", ipady=6, pady=(3, 0))

        col2 = tk.Frame(inputs_row, bg=C_CARD)
        col2.grid(row=0, column=1, sticky="ew", padx=(6, 0))
        tk.Label(col2, text="Reason for Partner (optional)", bg=C_CARD, fg=C_TEXT_MUTED, font=(FONT_FAMILY, 8)).pack(anchor="w")
        self.exempt_reason_entry = tk.Entry(
            col2, bg=C_INPUT, fg=C_TEXT, insertbackground=C_GOLD, relief="flat",
            highlightthickness=1, highlightbackground=C_BORDER, highlightcolor=C_GOLD,
            font=(FONT_FAMILY, 9),
        )
        self.exempt_reason_entry.pack(fill="x", ipady=6, pady=(3, 0))

        action_row = tk.Frame(ac, bg=C_CARD)
        action_row.pack(fill="x")
        self.add_exempt_btn = RoundedButton(
            action_row,
            "+ Exempt App & Notify Partner",
            self._add_exemption,
            bg=C_GOLD,
            hover_bg=C_GOLD_HOVER,
            fg=C_BG,
            parent_bg=C_CARD,
            width=225,
            height=35,
        )
        self.add_exempt_btn.pack(side="left")

        self.exempt_msg_lbl = tk.Label(
            action_row, text="", bg=C_CARD, fg=C_TEXT_MUTED, font=(FONT_FAMILY, 8)
        )
        self.exempt_msg_lbl.pack(side="left", padx=(10, 0))

        # Active Exemptions Card
        list_card = RoundedCard(self.exempt_frame, radius=14, padx=16, pady=12)
        list_card.pack(fill="both", expand=True)
        lc = list_card.inner

        hdr = tk.Frame(lc, bg=C_CARD)
        hdr.pack(fill="x", pady=(0, 8))
        tk.Label(
            hdr, text="ACTIVE EXEMPTIONS", bg=C_CARD, fg=C_TEXT_DIM, font=(FONT_FAMILY, 8, "bold")
        ).pack(side="left")
        RoundedButton(
            hdr,
            "Refresh",
            lambda: threading.Thread(target=self._bg_sync_exemptions, daemon=True).start(),
            bg=C_CARD_ALT,
            hover_bg=C_BTN_SEC_HOVER,
            fg=C_TEXT_MUTED,
            border=C_BORDER_SUBTLE,
            parent_bg=C_CARD,
            width=76,
            height=26,
            radius=8,
            font=(FONT_FAMILY, 8, "bold"),
        ).pack(side="right")

        canvas_wrap = tk.Frame(lc, bg=C_CARD, height=190)
        canvas_wrap.pack(fill="both", expand=True)
        canvas_wrap.pack_propagate(False)

        self.exempt_canvas = tk.Canvas(canvas_wrap, bg=C_CARD, highlightthickness=0)
        scrollbar = ttk.Scrollbar(
            canvas_wrap, orient="vertical", command=self.exempt_canvas.yview, style="Dark.Vertical.TScrollbar"
        )
        self.exempt_list_inner = tk.Frame(self.exempt_canvas, bg=C_CARD)
        self.exempt_list_inner.bind(
            "<Configure>",
            lambda _e: self.exempt_canvas.configure(scrollregion=self.exempt_canvas.bbox("all")),
        )
        self._exempt_window_id = self.exempt_canvas.create_window(
            (0, 0), window=self.exempt_list_inner, anchor="nw"
        )
        self.exempt_canvas.bind(
            "<Configure>",
            lambda e: self.exempt_canvas.itemconfigure(self._exempt_window_id, width=e.width),
        )
        self.exempt_canvas.configure(yscrollcommand=scrollbar.set)
        self.exempt_canvas.pack(side="left", fill="both", expand=True)
        scrollbar.pack(side="right", fill="y")

    # ── Extension Installer Actions ──────────────────────────────────────────

    def _rebuild_browser_buttons(self) -> None:
        self._browsers = extension_installer.detect_installed_browsers()
        for w in self.ext_btns.winfo_children():
            w.destroy()

        installed_names = [
            b["name"].replace("Google ", "").replace("Microsoft ", "")
            for b in self._browsers
            if b.get("installed")
        ]
        if installed_names:
            self.ext_installed_lbl.configure(
                text=f"Installed on: {', '.join(installed_names)}  ·  Click any browser to install or refresh.",
                fg=C_GREEN,
            )
        else:
            self.ext_installed_lbl.configure(
                text="Not installed on any browser yet — click a browser below for 1-click install.",
                fg=C_TEXT_MUTED,
            )

        if self._browsers:
            # Show ALL detected browsers (wrap into rows of 3 so Firefox is never hidden)
            for idx in range(0, len(self._browsers), 3):
                row_f = tk.Frame(self.ext_btns, bg=C_CARD)
                row_f.pack(fill="x", pady=(0 if idx == 0 else 6, 0))
                for b in self._browsers[idx:idx + 3]:
                    b_name = b["name"].replace("Google ", "").replace("Microsoft ", "")
                    is_inst = bool(b.get("installed"))
                    RoundedButton(
                        row_f,
                        f"✓ {b_name}" if is_inst else f"+ {b_name}",
                        lambda browser=b: self._install_browser_ext(browser),
                        bg=C_GREEN_BG if is_inst else C_BTN_SEC,
                        hover_bg="#123d2d" if is_inst else C_BTN_SEC_HOVER,
                        fg=C_GREEN if is_inst else C_GOLD,
                        border=C_GREEN_BORDER if is_inst else C_BORDER,
                        parent_bg=C_CARD,
                        padx=14,
                        height=34,
                    ).pack(side="left", padx=(0, 8))
                if idx == 0:
                    has_chromium = any(b.get("family") == "chromium" for b in self._browsers)
                    folder_family = "chromium" if has_chromium else "firefox"
                    RoundedButton(
                        row_f,
                        "Open Folder",
                        lambda fam=folder_family: self._open_ext_folder(fam),
                        bg=C_CARD_ALT,
                        hover_bg=C_BTN_SEC_HOVER,
                        fg=C_TEXT_MUTED,
                        border=C_BORDER_SUBTLE,
                        parent_bg=C_CARD,
                        padx=12,
                        height=34,
                    ).pack(side="right")
        else:
            row_f = tk.Frame(self.ext_btns, bg=C_CARD)
            row_f.pack(fill="x")
            RoundedButton(
                row_f,
                "Open Chromium Folder",
                lambda: self._open_ext_folder("chromium"),
                bg=C_BTN_SEC,
                hover_bg=C_BTN_SEC_HOVER,
                fg=C_GOLD,
                border=C_BORDER,
                parent_bg=C_CARD,
                height=34,
            ).pack(side="left", padx=(0, 8))
            RoundedButton(
                row_f,
                "Open Firefox Folder",
                lambda: self._open_ext_folder("firefox"),
                bg=C_CARD_ALT,
                hover_bg=C_BTN_SEC_HOVER,
                fg=C_TEXT_MUTED,
                border=C_BORDER_SUBTLE,
                parent_bg=C_CARD,
                height=34,
            ).pack(side="left")

    def _set_ext_hint(self, text: str, fg: str) -> None:
        self.ext_hint_lbl.configure(text=text, fg=fg)
        if text and not self.ext_hint_lbl.winfo_ismapped():
            self.ext_hint_lbl.pack(anchor="w", pady=(8, 0))

    def _install_browser_ext(self, browser: dict[str, str]) -> None:
        bname = browser.get("name", "Browser")
        self._set_ext_hint(f"Installing Temperance Logger into {bname} (approve system prompt if asked)…", C_GOLD)
        self._log(f"Installing Temperance Logger directly into {bname}…")

        def _worker() -> None:
            res = extension_installer.install_extension_for_browser(browser)

            def _done() -> None:
                if res.get("ok"):
                    path_to_copy = res.get("path", "")
                    if path_to_copy:
                        try:
                            self.root.clipboard_clear()
                            self.root.clipboard_append(path_to_copy)
                        except Exception:
                            pass
                    msg = res.get("message", f"Installed into {bname}.")
                    self._set_ext_hint(msg, C_GREEN)
                    self._log(msg)
                    self._rebuild_browser_buttons()
                    self._refresh_status()
                else:
                    err = res.get("error", "Extension install failed.")
                    self._set_ext_hint(err, C_RED)
                    self._log(f"Extension setup error ({bname}): {err}")

            self.root.after(0, _done)

        threading.Thread(target=_worker, daemon=True).start()

    def _open_ext_folder(self, family: str) -> None:
        ok, info = extension_installer.open_extension_folder(family)
        if ok:
            self._set_ext_hint(f"Opened folder: {info}", C_TEXT_MUTED)
        else:
            self._set_ext_hint(info, C_RED)

    # ── Exemptions Actions ───────────────────────────────────────────────────

    def _refresh_running_apps_dropdown(self) -> None:
        apps = _list_running_user_apps()
        self.running_combo["values"] = apps
        if apps and not self.running_var.get():
            self.running_combo.set("Select a running app…")

    def _on_pick_running_app(self, _e: tk.Event) -> None:
        val = self.running_var.get().strip()
        if val and not val.startswith("Select "):
            self.exempt_app_entry.delete(0, "end")
            self.exempt_app_entry.insert(0, val)

    def _bg_sync_exemptions(self) -> None:
        ok, items, _err = logger_daemon.fetch_remote_exemptions()
        if ok:
            self._exemptions = items
            self.root.after(0, self._render_exemptions_list)

    def _render_exemptions_list(self) -> None:
        self.tab_exempt_btn.set_style(text=f"Exempt Apps ({len(self._exemptions)})")
        for child in self.exempt_list_inner.winfo_children():
            child.destroy()

        if not self._exemptions:
            tk.Label(
                self.exempt_list_inner,
                text="No apps exempted yet. All desktop apps are included in your daily review.",
                bg=C_CARD,
                fg=C_TEXT_DIM,
                font=(FONT_FAMILY, 9),
                pady=18,
            ).pack(anchor="center")
            return

        for item in self._exemptions:
            card = RoundedCard(
                self.exempt_list_inner,
                fill=C_INPUT,
                border=C_BORDER_SUBTLE,
                parent_bg=C_CARD,
                radius=10,
                padx=12,
                pady=8,
            )
            card.pack(fill="x", pady=(0, 6))
            row = card.inner

            ex_id = item.get("id")
            disp = str(item.get("display_name") or item.get("app_identifier") or "")
            if ex_id is not None:
                RoundedButton(
                    row,
                    "Remove",
                    lambda eid=int(ex_id), name=disp: self._remove_exemption(eid, name),
                    bg=C_CARD_ALT,
                    hover_bg=C_RED_BTN,
                    fg=C_TEXT_MUTED,
                    parent_bg=C_INPUT,
                    width=74,
                    height=28,
                    radius=8,
                    font=(FONT_FAMILY, 8, "bold"),
                ).pack(side="right", padx=(8, 0))

            left = tk.Frame(row, bg=C_INPUT)
            left.pack(side="left", fill="x", expand=True)

            top = tk.Frame(left, bg=C_INPUT)
            top.pack(anchor="w")
            ident = str(item.get("app_identifier") or "")
            plat = str(item.get("platform") or "all")
            tk.Label(top, text=disp, bg=C_INPUT, fg=C_TEXT, font=(FONT_FAMILY, 9, "bold")).pack(side="left")
            if ident and ident.lower() != disp.lower():
                tk.Label(top, text=f"({ident})", bg=C_INPUT, fg=C_TEXT_DIM, font=(FONT_MONO, 8)).pack(side="left", padx=(6, 0))
            tk.Label(
                top, text=plat, bg=C_CARD_ALT, fg=C_TEXT_MUTED,
                font=(FONT_FAMILY, 7, "bold"), padx=6, pady=1,
            ).pack(side="left", padx=(8, 0))
            if item.get("high_risk"):
                tk.Label(
                    top, text="Partner Flagged Risk", bg=C_RED_BG, fg=C_RED,
                    font=(FONT_FAMILY, 7, "bold"), padx=6, pady=1,
                ).pack(side="left", padx=(6, 0))

            reason = str(item.get("reason") or "")
            if reason:
                tk.Label(left, text=reason, bg=C_INPUT, fg=C_TEXT_MUTED, font=(FONT_FAMILY, 8)).pack(anchor="w", pady=(2, 0))

    def _add_exemption(self) -> None:
        app_name = self.exempt_app_entry.get().strip()
        reason = self.exempt_reason_entry.get().strip()
        if not app_name:
            self.exempt_msg_lbl.configure(text="Enter a process or app name.", fg=C_RED)
            return

        self.add_exempt_btn.set_disabled(True)
        self.exempt_msg_lbl.configure(text="Saving & alerting partner…", fg=C_GOLD)

        def _worker() -> None:
            res = logger_daemon.add_remote_exemption(app_name, app_name, reason)

            def _done() -> None:
                self.add_exempt_btn.set_disabled(False)
                if res.get("ok"):
                    self.exempt_app_entry.delete(0, "end")
                    self.exempt_reason_entry.delete(0, "end")
                    self._exemptions = store.get_exempt_apps()
                    self._render_exemptions_list()
                    self.exempt_msg_lbl.configure(text="Exempted — partner notified.", fg=C_GREEN)
                    self._log(f"Exempted '{app_name}' (partner notified immediately).")
                else:
                    self.exempt_msg_lbl.configure(text=res.get("error", "Failed"), fg=C_RED)

            self.root.after(0, _done)

        threading.Thread(target=_worker, daemon=True).start()

    def _remove_exemption(self, ex_id: int, name: str) -> None:
        self.exempt_msg_lbl.configure(text=f"Removing {name}…", fg=C_GOLD)

        def _worker() -> None:
            res = logger_daemon.remove_remote_exemption(ex_id)

            def _done() -> None:
                if res.get("ok"):
                    self._exemptions = store.get_exempt_apps()
                    self._render_exemptions_list()
                    self.exempt_msg_lbl.configure(text=f"Removed '{name}' — partner notified.", fg=C_GREEN)
                    self._log(f"Removed exemption for '{name}' (partner notified).")
                else:
                    self.exempt_msg_lbl.configure(text=res.get("error", "Remove failed"), fg=C_RED)

            self.root.after(0, _done)

        threading.Thread(target=_worker, daemon=True).start()

    # ── Status & Core Actions ────────────────────────────────────────────────

    def _log(self, msg: str) -> None:
        stamp = datetime.now().strftime("%H:%M:%S")
        self.log_text.configure(state="normal")
        self.log_text.insert("end", f"[{stamp}] {msg}\n")
        self.log_text.see("end")
        self.log_text.configure(state="disabled")

    def _refresh_status(self) -> None:
        linked = bool(store.get_setting("web_api_key", ""))
        stopped = logger_daemon.is_logging_stopped_by_user()
        last_sync = store.get_setting("last_sync_at", "")
        queued = store.pending_count()
        dev_name = store.get_setting("device_name", platform.node())

        if not linked:
            self.status_pill.update_pill("● Not Linked (Idle)", C_AMBER_BG, C_AMBER, C_AMBER_BORDER)
            self.stop_btn.set_style(text="End Logging", bg=C_BTN_SEC, hover_bg=C_BTN_SEC, fg=C_TEXT_DIM)
            self.stop_btn.set_disabled(True)
        elif stopped:
            self.status_pill.update_pill("● Logging Paused", C_RED_BG, C_RED, "#6b2231")
            self.stop_btn.set_disabled(False)
            self.stop_btn.set_style(text="Resume Logging", bg="#0f766e", hover_bg="#0d9488", fg="#ffffff")
        else:
            self.status_pill.update_pill("● Active Logging", C_GREEN_BG, C_GREEN, C_GREEN_BORDER)
            self.stop_btn.set_disabled(False)
            self.stop_btn.set_style(text="End Logging", bg=C_RED_BTN, hover_bg=C_RED_BTN_HOVER, fg="#ffffff")

        self.kpi_link_val.configure(
            text="Linked" if linked else "Not Linked",
            fg=C_GREEN if linked else C_AMBER,
        )
        self.kpi_queue_val.configure(text=str(queued), fg=C_TEXT)
        self.kpi_sync_val.configure(
            text=last_sync[11:19] + " UTC" if len(last_sync) >= 19 else "Never",
            fg=C_TEXT if last_sync else C_TEXT_DIM,
        )
        self.device_title_lbl.configure(text=dev_name)
        self.link_btn.set_style(text="Switch Account" if linked else "Sign In / Create Account")
        self.tab_exempt_btn.set_style(text=f"Exempt Apps ({len(store.get_exempt_apps())})")

        # Poll live daemon/extension status asynchronously
        def _poll_daemon() -> None:
            st = extension_installer.check_daemon_status()
            running = bool(st.get("running"))
            if not running:
                txt, col = "Daemon not running", C_AMBER if linked and not stopped else C_TEXT_DIM
            else:
                connected = st.get("browsers_connected") or []
                if isinstance(connected, list) and connected:
                    labels = [str(b).capitalize() for b in connected]
                    txt, col = f"● Connected ({', '.join(labels)})", C_GREEN
                elif st.get("chromium_connected") or st.get("firefox_connected"):
                    parts = []
                    if st.get("chromium_connected"):
                        parts.append("Chromium")
                    if st.get("firefox_connected"):
                        parts.append("Firefox")
                    txt, col = f"● Connected ({', '.join(parts)})", C_GREEN
                else:
                    txt, col = "Not connected yet", C_AMBER

            def _apply_live() -> None:
                self.ext_status_lbl.configure(text=txt, fg=col)
                if linked and not stopped:
                    if running:
                        self.status_pill.update_pill("● Active Logging", C_GREEN_BG, C_GREEN, C_GREEN_BORDER)
                    else:
                        self.status_pill.update_pill("● Daemon Stopped", C_AMBER_BG, C_AMBER, C_AMBER_BORDER)

            self.root.after(0, _apply_live)

        threading.Thread(target=_poll_daemon, daemon=True).start()

    def _open_dashboard(self) -> None:
        base = store.get_setting("web_api_url", DEFAULT_WEB_URL).rstrip("/")
        webbrowser.open(f"{base}/dashboard")

    def _open_link_modal(self) -> None:
        modal = DarkModal(self.root, "Temperance Account", width=450)
        b = modal.body

        state: dict[str, Any] = {
            "mode": "signin",        # "signin" | "register" | "verify"
            "pending_uid": None,
            "email": "",
            "password": "",
            "device_name": store.get_setting("device_name", platform.node()),
        }

        title_lbl = tk.Label(b, text="Sign In & Link Computer", bg=C_BG, fg=C_TEXT, font=(FONT_FAMILY, 12, "bold"))
        title_lbl.pack(anchor="w")
        sub_lbl = tk.Label(
            b,
            text="Sign in to an existing Temperance account or create a new one. Logging starts once linked.",
            bg=C_BG,
            fg=C_TEXT_MUTED,
            font=(FONT_FAMILY, 8),
            wraplength=400,
            justify="left",
        )
        sub_lbl.pack(anchor="w", pady=(2, 12))

        # Segmented switcher: Sign In | Create Account
        tab_bar = tk.Frame(b, bg=C_CARD, highlightbackground=C_BORDER, highlightthickness=1, padx=3, pady=3)
        tab_bar.pack(fill="x", pady=(0, 10))

        form_host = tk.Frame(b, bg=C_BG)
        form_host.pack(fill="x")

        err_lbl = tk.Label(b, text="", bg=C_BG, fg=C_RED, font=(FONT_FAMILY, 8), wraplength=400, justify="left")
        err_lbl.pack(anchor="w", pady=(8, 0))

        btn_row = tk.Frame(b, bg=C_BG)
        btn_row.pack(fill="x", pady=(14, 0))

        entries: dict[str, tk.Entry] = {}
        submit_btn_ref: list[RoundedButton] = []

        def _make_field(parent: tk.Widget, label: str, initial: str = "", show: str = "") -> tk.Entry:
            tk.Label(parent, text=label, bg=C_BG, fg=C_TEXT_MUTED, font=(FONT_FAMILY, 8)).pack(anchor="w", pady=(6, 2))
            e = tk.Entry(
                parent, bg=C_INPUT, fg=C_TEXT, insertbackground=C_GOLD, relief="flat",
                highlightthickness=1, highlightbackground=C_BORDER, highlightcolor=C_GOLD,
                font=(FONT_FAMILY, 9), show=show,
            )
            e.pack(fill="x", ipady=6)
            if initial:
                e.insert(0, initial)
            return e

        def _modal_feedback(msg: str, fg: str = C_RED, reenable: bool = True) -> None:
            if not modal.winfo_exists():
                return
            if reenable and submit_btn_ref:
                submit_btn_ref[0].set_disabled(False)
            err_lbl.configure(text=msg, fg=fg)

        def _link_device(email: str, pwd: str, dname: str) -> None:
            base = store.get_setting("web_api_url", DEFAULT_WEB_URL).rstrip("/")
            resp = requests.post(
                f"{base}/api/auth/device-link",
                json={
                    "email": email,
                    "password": pwd,
                    "deviceName": dname,
                    "platform": "windows" if IS_WINDOWS else "linux",
                },
                timeout=15,
            )
            data = resp.json()
            if resp.status_code == 200 and data.get("apiKey"):
                # If switching away from an already-linked account, flush pending events and
                # notify the previous partner BEFORE replacing web_api_key.
                old_key = store.get_setting("web_api_key", "")
                if old_key and old_key != data["apiKey"]:
                    try:
                        logger_daemon.sync_queued_events()
                    except Exception:
                        pass
                    try:
                        logger_daemon.notify_logging_state(
                            "stop_by_user",
                            f"User switched Temperance account on desktop '{dname}'",
                        )
                    except Exception:
                        pass

                store.set_setting("web_api_url", base)
                store.set_setting("web_api_key", data["apiKey"])
                store.set_setting("device_name", dname)
                store.set_setting("logging_stopped_by_user", "0")

                def _ok() -> None:
                    if modal.winfo_exists():
                        modal.destroy()
                    self._log(f"Linked device '{dname}' successfully. Starting persistent background logger…")
                    self._refresh_status()
                    threading.Thread(target=self._bg_sync_exemptions, daemon=True).start()
                    threading.Thread(target=self._bg_ensure_daemon_service, daemon=True).start()

                self.root.after(0, _ok)
            else:
                err_msg = data.get("error", f"HTTP {resp.status_code}")
                self.root.after(0, lambda m=err_msg: _modal_feedback(m, C_RED, True))

        def _submit() -> None:
            mode = state["mode"]
            base = store.get_setting("web_api_url", DEFAULT_WEB_URL).rstrip("/")

            if mode == "signin":
                email = entries["email"].get().strip()
                pwd = entries["password"].get()
                dname = entries["device"].get().strip() or platform.node()
                if not email or not pwd:
                    err_lbl.configure(text="Email and password are required.", fg=C_RED)
                    return
                if submit_btn_ref:
                    submit_btn_ref[0].set_disabled(True)
                err_lbl.configure(text="Signing in and linking device…", fg=C_GOLD)

                def _w() -> None:
                    try:
                        _link_device(email, pwd, dname)
                    except Exception as exc:
                        err_msg = str(exc)
                        self.root.after(0, lambda m=err_msg: _modal_feedback(m, C_RED, True))

                threading.Thread(target=_w, daemon=True).start()

            elif mode == "register":
                email = entries["email"].get().strip()
                pwd = entries["password"].get()
                confirm = entries["confirm"].get()
                dname = entries["device"].get().strip() or platform.node()
                if not email or "@" not in email:
                    err_lbl.configure(text="Enter a valid email address.", fg=C_RED)
                    return
                if len(pwd) < 8:
                    err_lbl.configure(text="Password must be at least 8 characters.", fg=C_RED)
                    return
                if pwd != confirm:
                    err_lbl.configure(text="Passwords do not match.", fg=C_RED)
                    return
                state["email"] = email
                state["password"] = pwd
                state["device_name"] = dname
                if submit_btn_ref:
                    submit_btn_ref[0].set_disabled(True)
                err_lbl.configure(text="Creating your Temperance account…", fg=C_GOLD)

                def _w() -> None:
                    try:
                        resp = requests.post(
                            f"{base}/api/auth/register",
                            json={"email": email, "password": pwd, "role": "user"},
                            timeout=15,
                        )
                        data = resp.json()
                        if resp.status_code == 200 and data.get("userId"):
                            state["pending_uid"] = int(data["userId"])

                            def _to_verify() -> None:
                                if not modal.winfo_exists():
                                    return
                                state["mode"] = "verify"
                                err_lbl.configure(text=f"Verification code sent to {email}.", fg=C_GREEN)
                                _render()

                            self.root.after(0, _to_verify)
                        else:
                            err_msg = data.get("error", f"HTTP {resp.status_code}")
                            self.root.after(0, lambda m=err_msg: _modal_feedback(m, C_RED, True))
                    except Exception as exc:
                        err_msg = str(exc)
                        self.root.after(0, lambda m=err_msg: _modal_feedback(m, C_RED, True))

                threading.Thread(target=_w, daemon=True).start()

            elif mode == "verify":
                code = "".join(ch for ch in entries["code"].get().strip() if ch.isdigit())
                uid = state["pending_uid"]
                if len(code) < 6 or not uid:
                    err_lbl.configure(text="Enter the full 6-digit verification code.", fg=C_RED)
                    return
                if submit_btn_ref:
                    submit_btn_ref[0].set_disabled(True)
                err_lbl.configure(text="Verifying email and linking device…", fg=C_GOLD)

                def _w() -> None:
                    try:
                        resp = requests.post(
                            f"{base}/api/auth/verify",
                            json={"userId": uid, "code": code},
                            timeout=15,
                        )
                        data = resp.json()
                        if resp.status_code != 200:
                            err_msg = data.get("error", f"HTTP {resp.status_code}")
                            self.root.after(0, lambda m=err_msg: _modal_feedback(m, C_RED, True))
                            return
                        _link_device(state["email"], state["password"], state["device_name"])
                    except Exception as exc:
                        err_msg = str(exc)
                        self.root.after(0, lambda m=err_msg: _modal_feedback(m, C_RED, True))

                threading.Thread(target=_w, daemon=True).start()

        def _resend() -> None:
            uid = state["pending_uid"]
            if not uid:
                return
            base = store.get_setting("web_api_url", DEFAULT_WEB_URL).rstrip("/")
            err_lbl.configure(text="Resending code…", fg=C_GOLD)

            def _w() -> None:
                try:
                    resp = requests.put(f"{base}/api/auth/verify", json={"userId": uid}, timeout=15)
                    if resp.status_code == 200:
                        self.root.after(0, lambda: _modal_feedback("New verification code sent.", C_GREEN, False))
                    else:
                        err_msg = resp.json().get("error", f"HTTP {resp.status_code}")
                        self.root.after(0, lambda m=err_msg: _modal_feedback(m, C_RED, False))
                except Exception as exc:
                    err_msg = str(exc)
                    self.root.after(0, lambda m=err_msg: _modal_feedback(m, C_RED, False))

            threading.Thread(target=_w, daemon=True).start()

        def _set_mode(new_mode: str) -> None:
            if "email" in entries and entries["email"].winfo_exists():
                state["email"] = entries["email"].get().strip()
            if "device" in entries and entries["device"].winfo_exists():
                state["device_name"] = entries["device"].get().strip() or state["device_name"]
            state["mode"] = new_mode
            err_lbl.configure(text="")
            _render()

        def _render() -> None:
            for w in tab_bar.winfo_children():
                w.destroy()
            for w in form_host.winfo_children():
                w.destroy()
            for w in btn_row.winfo_children():
                w.destroy()
            entries.clear()
            submit_btn_ref.clear()

            mode = state["mode"]
            if mode in ("signin", "register"):
                if not tab_bar.winfo_ismapped():
                    tab_bar.pack(fill="x", pady=(0, 10), before=form_host)
                for m_id, m_lbl in (("signin", "Sign In"), ("register", "Create Account")):
                    active = mode == m_id
                    RoundedButton(
                        tab_bar,
                        m_lbl,
                        lambda m=m_id: _set_mode(m),
                        bg=C_GOLD_DIM if active else C_CARD,
                        hover_bg=C_GOLD_DIM if active else C_BTN_SEC_HOVER,
                        fg=C_GOLD if active else C_TEXT_MUTED,
                        border=C_GOLD if active else C_CARD,
                        parent_bg=C_CARD,
                        width=192,
                        height=30,
                    ).pack(side="left", expand=True, fill="x", padx=2)
            else:
                tab_bar.pack_forget()

            if mode == "signin":
                title_lbl.configure(text="Sign In & Link Computer")
                sub_lbl.configure(text="Sign in with your Temperance account to start syncing daily logs.")
                entries["email"] = _make_field(form_host, "Email", initial=state["email"])
                entries["password"] = _make_field(form_host, "Password", show="•")
                entries["device"] = _make_field(form_host, "Device Name", initial=state["device_name"])
                sbtn = RoundedButton(btn_row, "Sign In & Link", _submit, bg=C_GOLD, hover_bg=C_GOLD_HOVER, fg=C_BG, parent_bg=C_BG, width=140, height=36)
                sbtn.pack(side="right")
                submit_btn_ref.append(sbtn)
                RoundedButton(btn_row, "Cancel", modal.destroy, bg=C_BTN_SEC, hover_bg=C_BTN_SEC_HOVER, fg=C_TEXT, border=C_BORDER, parent_bg=C_BG, width=90, height=36).pack(side="right", padx=(0, 8))
                modal.after(40, lambda: entries["email"].focus_set() if "email" in entries and entries["email"].winfo_exists() else None)

            elif mode == "register":
                title_lbl.configure(text="Create Temperance Account")
                sub_lbl.configure(text="We'll email a 6-digit verification code, then automatically link this computer.")
                entries["email"] = _make_field(form_host, "Email", initial=state["email"])
                entries["password"] = _make_field(form_host, "Password (8+ characters)", show="•")
                entries["confirm"] = _make_field(form_host, "Confirm Password", show="•")
                entries["device"] = _make_field(form_host, "Device Name", initial=state["device_name"])
                sbtn = RoundedButton(btn_row, "Create Account", _submit, bg=C_GOLD, hover_bg=C_GOLD_HOVER, fg=C_BG, parent_bg=C_BG, width=144, height=36)
                sbtn.pack(side="right")
                submit_btn_ref.append(sbtn)
                RoundedButton(btn_row, "Cancel", modal.destroy, bg=C_BTN_SEC, hover_bg=C_BTN_SEC_HOVER, fg=C_TEXT, border=C_BORDER, parent_bg=C_BG, width=90, height=36).pack(side="right", padx=(0, 8))
                modal.after(40, lambda: entries["email"].focus_set() if "email" in entries and entries["email"].winfo_exists() else None)

            else:
                title_lbl.configure(text="Verify Your Email")
                sub_lbl.configure(text=f"Enter the 6-digit code sent to {state['email']}. This device will link automatically.")
                entries["code"] = _make_field(form_host, "6-Digit Verification Code")
                sbtn = RoundedButton(btn_row, "Verify & Link", _submit, bg=C_GOLD, hover_bg=C_GOLD_HOVER, fg=C_BG, parent_bg=C_BG, width=136, height=36)
                sbtn.pack(side="right")
                submit_btn_ref.append(sbtn)
                RoundedButton(btn_row, "Resend", _resend, bg=C_BTN_SEC, hover_bg=C_BTN_SEC_HOVER, fg=C_GOLD, border=C_BORDER, parent_bg=C_BG, width=82, height=36).pack(side="left")
                RoundedButton(btn_row, "Back", lambda: _set_mode("register"), bg=C_BTN_SEC, hover_bg=C_BTN_SEC_HOVER, fg=C_TEXT, border=C_BORDER, parent_bg=C_BG, width=76, height=36).pack(side="left", padx=(8, 0))
                modal.after(40, lambda: entries["code"].focus_set() if "code" in entries and entries["code"].winfo_exists() else None)

            modal.after(20, lambda: modal._center_and_grab(self.root, 450))

        _render()
        modal.bind("<Return>", lambda _e: _submit())

    def _sync_now(self) -> None:
        self.sync_btn.set_disabled(True)
        self._log("Syncing queued events & privacy/exemption settings…")

        def _worker() -> None:
            n = logger_daemon.sync_queued_events()
            self._exemptions = store.get_exempt_apps()
            sync_status = store.get_setting("last_sync_status", "")

            def _done() -> None:
                self.sync_btn.set_disabled(False)
                if sync_status and sync_status != "ok" and n == 0:
                    self._log(f"Sync failed: {sync_status}")
                else:
                    self._log(f"Synced {n} queued event(s).")
                self._refresh_status()

            self.root.after(0, _done)

        threading.Thread(target=_worker, daemon=True).start()

    def _run_audit(self) -> None:
        self.audit_btn.set_disabled(True)
        self._log("Running read-only device readiness & circumvention audit…")

        def _worker() -> None:
            res = audit_scanner.run_and_upload_audit()

            def _done() -> None:
                self.audit_btn.set_disabled(False)
                if not res.get("ok"):
                    self._log(f"Audit failed: {res.get('error')}")
                    return
                audit = res.get("audit", {})
                self._log(
                    f"Audit complete ({audit.get('overall_readiness', 'unknown')}): {audit.get('summary', '')}"
                )
                findings = audit.get("findings", [])
                if not findings:
                    self._log("  [READY] No circumvention risks detected.")
                for f in findings[:8]:
                    self._log(f"  [{f.get('severity', '').upper()}] {f.get('title')}: {f.get('recommendation')}")
                if res.get("local_only"):
                    warn = res.get("upload_warning")
                    if warn:
                        self._log(f"Displayed local audit (cloud sync skipped: {warn}).")
                    else:
                        self._log("Local pre-link audit complete — sign in anytime to sync AI recommendations to your Web Dashboard.")
                else:
                    self._log("Full interactive checklist saved to your Web Dashboard.")
                self._show_audit_modal(res)

            self.root.after(0, _done)

        threading.Thread(target=_worker, daemon=True).start()

    def _show_audit_modal(self, res: dict[str, Any]) -> None:
        audit = res.get("audit") or {}
        readiness = str(audit.get("overall_readiness", "ready")).lower()
        summary = str(audit.get("summary", ""))
        findings = audit.get("findings") or []
        local_only = bool(res.get("local_only"))

        modal = DarkModal(self.root, "Device Readiness Audit", width=540)
        b = modal.body

        hdr = tk.Frame(b, bg=C_BG)
        hdr.pack(fill="x")
        tk.Label(
            hdr,
            text="Device Readiness Audit",
            bg=C_BG,
            fg=C_TEXT,
            font=(FONT_FAMILY, 13, "bold"),
        ).pack(side="left")

        if readiness in ("ready", "strong"):
            pill_txt, pill_fg, pill_bg = "READY", C_GREEN, C_GREEN_BG
        elif readiness == "moderate":
            pill_txt, pill_fg, pill_bg = "REVIEW", C_AMBER, C_AMBER_BG
        else:
            pill_txt, pill_fg, pill_bg = "ATTENTION", C_RED, C_RED_BG

        tk.Label(
            hdr,
            text=f"  {pill_txt}  ",
            bg=pill_bg,
            fg=pill_fg,
            font=(FONT_FAMILY, 8, "bold"),
            pady=3,
        ).pack(side="right")

        tk.Label(
            b,
            text=summary or "Read-only scan complete.",
            bg=C_BG,
            fg=C_TEXT_MUTED,
            font=(FONT_FAMILY, 9),
            wraplength=490,
            justify="left",
        ).pack(anchor="w", pady=(8, 12))

        list_wrap = tk.Frame(b, bg=C_BG)
        list_wrap.pack(fill="both", expand=True)
        audit_canvas = tk.Canvas(
            list_wrap,
            bg=C_BG,
            highlightthickness=0,
            height=min(340, max(90, len(findings[:8]) * 86)),
        )
        audit_scroll = ttk.Scrollbar(
            list_wrap, orient="vertical", command=audit_canvas.yview, style="Dark.Vertical.TScrollbar"
        )
        list_frame = tk.Frame(audit_canvas, bg=C_BG)
        list_frame.bind(
            "<Configure>",
            lambda _e: audit_canvas.configure(scrollregion=audit_canvas.bbox("all")),
        )
        _audit_win_id = audit_canvas.create_window((0, 0), window=list_frame, anchor="nw")
        audit_canvas.bind(
            "<Configure>",
            lambda e: audit_canvas.itemconfigure(_audit_win_id, width=e.width),
        )
        audit_canvas.configure(yscrollcommand=audit_scroll.set)
        audit_canvas.pack(side="left", fill="both", expand=True)
        if len(findings) > 3:
            audit_scroll.pack(side="right", fill="y")

        if not findings:
            card = tk.Frame(list_frame, bg=C_CARD, highlightbackground=C_BORDER, highlightthickness=1)
            card.pack(fill="x", pady=(0, 8))
            tk.Label(
                card,
                text="No circumvention risks detected on this computer.",
                bg=C_CARD,
                fg=C_GREEN,
                font=(FONT_FAMILY, 9, "bold"),
                padx=12,
                pady=10,
            ).pack(anchor="w")
        else:
            for f in findings[:8]:
                sev = str(f.get("severity", "low")).lower()
                if sev == "high":
                    s_fg, s_bg = C_RED, C_RED_BG
                elif sev == "medium":
                    s_fg, s_bg = C_AMBER, C_AMBER_BG
                else:
                    s_fg, s_bg = C_GREEN, C_GREEN_BG

                card = tk.Frame(list_frame, bg=C_CARD, highlightbackground=C_BORDER, highlightthickness=1)
                card.pack(fill="x", pady=(0, 8))
                top_r = tk.Frame(card, bg=C_CARD)
                top_r.pack(fill="x", padx=12, pady=(8, 3))
                tk.Label(
                    top_r,
                    text=f" {sev.upper()} ",
                    bg=s_bg,
                    fg=s_fg,
                    font=(FONT_FAMILY, 7, "bold"),
                    pady=1,
                ).pack(side="left", padx=(0, 8))
                tk.Label(
                    top_r,
                    text=str(f.get("title", "")),
                    bg=C_CARD,
                    fg=C_TEXT,
                    font=(FONT_FAMILY, 9, "bold"),
                    wraplength=400,
                    justify="left",
                ).pack(side="left", anchor="w")

                rec = str(f.get("recommendation", "")).strip()
                if rec:
                    tk.Label(
                        card,
                        text=rec,
                        bg=C_CARD,
                        fg=C_TEXT_MUTED,
                        font=(FONT_FAMILY, 8),
                        wraplength=465,
                        justify="left",
                    ).pack(anchor="w", padx=12, pady=(0, 8))

        note = (
            "Offline pre-link scan — sign in anytime to also save AI recommendations to your Web Dashboard."
            if local_only
            else "Synced to your Web Dashboard for full AI review."
        )
        tk.Label(
            b,
            text=note,
            bg=C_BG,
            fg=C_GREEN if not local_only else C_TEXT_DIM,
            font=(FONT_FAMILY, 8),
            wraplength=490,
            justify="left",
        ).pack(anchor="w", pady=(4, 12))

        btn_r = tk.Frame(b, bg=C_BG)
        btn_r.pack(fill="x")
        RoundedButton(
            btn_r,
            "Done",
            modal.destroy,
            bg=C_GOLD,
            hover_bg=C_GOLD_HOVER,
            fg="#111827",
            parent_bg=C_BG,
            width=96,
            height=34,
        ).pack(side="right")

    def _toggle_logging(self) -> None:
        stopped = logger_daemon.is_logging_stopped_by_user()
        if stopped:
            store.set_setting("logging_stopped_by_user", "0")
            def _notify_resume() -> None:
                ok = logger_daemon.notify_logging_state("resume", "")
                msg = (
                    "Logging resumed (partner notified)."
                    if ok
                    else "Logging resumed (offline — partner alert queued for immediate delivery when online)."
                )
                self.root.after(0, lambda m=msg: self._log(m))
            threading.Thread(target=_notify_resume, daemon=True).start()
            threading.Thread(target=self._bg_ensure_daemon_service, daemon=True).start()
            self._refresh_status()
            return

        modal = DarkModal(self.root, "End Logging?", width=440)
        b = modal.body
        tk.Label(b, text="End Activity Logging?", bg=C_BG, fg=C_RED, font=(FONT_FAMILY, 12, "bold")).pack(anchor="w")
        tk.Label(
            b,
            text="Your accountability partner will receive an IMMEDIATE Push and/or Email alert, and this pause will appear in today's daily report.",
            bg=C_BG,
            fg=C_TEXT_MUTED,
            font=(FONT_FAMILY, 9),
            wraplength=390,
            justify="left",
        ).pack(anchor="w", pady=(6, 12))

        tk.Label(b, text="Optional note for your partner:", bg=C_BG, fg=C_TEXT_MUTED, font=(FONT_FAMILY, 8)).pack(anchor="w")
        reason_e = tk.Entry(
            b, bg=C_INPUT, fg=C_TEXT, insertbackground=C_GOLD, relief="flat",
            highlightthickness=1, highlightbackground=C_BORDER, highlightcolor=C_GOLD,
            font=(FONT_FAMILY, 9),
        )
        reason_e.pack(fill="x", ipady=6, pady=(4, 16))

        row = tk.Frame(b, bg=C_BG)
        row.pack(fill="x")

        def _confirm() -> None:
            reason = reason_e.get().strip()
            modal.destroy()
            store.set_setting("logging_stopped_by_user", "1")
            def _notify_stop() -> None:
                ok = logger_daemon.notify_logging_state("stop_by_user", reason)
                msg = (
                    "Logging ended. Immediate alert sent to partner."
                    if ok
                    else "Logging ended. Offline — partner alert queued for immediate delivery once online."
                )
                self.root.after(0, lambda m=msg: self._log(m))
            threading.Thread(target=_notify_stop, daemon=True).start()
            self._refresh_status()

        RoundedButton(row, "End Logging & Alert Partner", _confirm, bg=C_RED_BTN, hover_bg=C_RED_BTN_HOVER, fg="#ffffff", parent_bg=C_BG, width=215, height=36).pack(side="right")
        RoundedButton(row, "Cancel", modal.destroy, bg=C_BTN_SEC, hover_bg=C_BTN_SEC_HOVER, fg=C_TEXT, border=C_BORDER, parent_bg=C_BG, width=94, height=36).pack(side="right", padx=(0, 8))


def main() -> None:
    root = tk.Tk(className="Temperance")
    TemperanceV2App(root)
    root.mainloop()


if __name__ == "__main__":
    main()
