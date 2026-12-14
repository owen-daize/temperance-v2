"""
Temperance v2 — Sleek, Lightweight Cross-Platform Desktop UI (Linux & Windows).

Zero heavyweight GUI frameworks (pure Python tkinter + Pillow), styled to match
the Temperance midnight-navy & gold design language with the unified Equilibrium
Horizon app icon.

Capabilities:
  - Native app icon & modern dark card interface
  - Sign in & link this device (`/api/auth/device-link`)
  - Live logging status, queued events, last sync & manual Sync Now
  - Run First-Time Device Readiness & Circumvention Audit (`/api/v2/audit`)
  - Manage App / Program Exemptions (`/api/v2/exemptions`, always notifies partner)
  - Voluntarily End Logging (immediate partner alert) or Resume Logging
  - Open the Temperance web dashboard
"""

from __future__ import annotations

import os
import platform
import subprocess
import sys
import threading
import tkinter as tk
from datetime import datetime
from pathlib import Path
from tkinter import ttk
from typing import Any, Callable
import webbrowser

import requests

from desktop import CLIENT_VERSION, audit_scanner, logger_daemon, store

DEFAULT_WEB_URL = "https://temperance-app.vercel.app"
IS_WINDOWS = sys.platform == "win32"
ASSETS_DIR = Path(__file__).resolve().parent / "assets"

# Design tokens — aligned with Temperance Webapp & Brand Icon
C_BG = "#0b101d"
C_CARD = "#131b2e"
C_CARD_ALT = "#182238"
C_INPUT = "#0f172a"
C_BORDER = "#24314f"
C_BORDER_SUBTLE = "#1c2740"
C_GOLD = "#d8b85c"
C_GOLD_HOVER = "#e6ca75"
C_GOLD_DIM = "#2c281c"
C_TEXT = "#f1f5f9"
C_TEXT_MUTED = "#94a3b8"
C_TEXT_DIM = "#64748b"
C_GREEN = "#10b981"
C_GREEN_BG = "#0d2922"
C_RED = "#f87171"
C_RED_BG = "#2f151b"
C_RED_BTN = "#991b1b"
C_RED_BTN_HOVER = "#b91c1c"
C_AMBER = "#fbbf24"
C_AMBER_BG = "#2b2212"
C_BTN_SEC = "#1d2842"
C_BTN_SEC_HOVER = "#273558"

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


def _list_running_user_apps() -> list[str]:
    """Return a clean, deduplicated sorted list of running user-facing app/process names."""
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
            # Prefer visible X11 window processes via wmctrl/xprop or fall back to user ps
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


class PillButton(tk.Label):
    """Sleek flat modern button with smooth hover transitions."""

    def __init__(
        self,
        parent: tk.Misc,
        text: str,
        command: Callable[[], None],
        *,
        bg: str = C_BTN_SEC,
        hover_bg: str = C_BTN_SEC_HOVER,
        fg: str = C_TEXT,
        font: tuple[Any, ...] = (FONT_FAMILY, 9, "bold"),
        padx: int = 14,
        pady: int = 8,
        border_color: str | None = None,
    ) -> None:
        self._bg = bg
        self._hover_bg = hover_bg
        self._fg = fg
        self._command = command
        self._disabled = False

        super().__init__(
            parent,
            text=text,
            bg=bg,
            fg=fg,
            font=font,
            padx=padx,
            pady=pady,
            cursor="hand2",
            highlightthickness=1 if border_color else 0,
            highlightbackground=border_color or bg,
            highlightcolor=border_color or bg,
        )
        self.bind("<Enter>", self._on_enter)
        self.bind("<Leave>", self._on_leave)
        self.bind("<Button-1>", self._on_click)

    def _on_enter(self, _e: tk.Event) -> None:
        if not self._disabled:
            self.configure(bg=self._hover_bg)

    def _on_leave(self, _e: tk.Event) -> None:
        if not self._disabled:
            self.configure(bg=self._bg)

    def _on_click(self, _e: tk.Event) -> None:
        if not self._disabled and self._command:
            self._command()

    def set_disabled(self, disabled: bool) -> None:
        self._disabled = disabled
        self.configure(
            cursor="" if disabled else "hand2",
            fg=C_TEXT_DIM if disabled else self._fg,
            bg=C_CARD_ALT if disabled else self._bg,
        )

    def set_style(self, *, text: str | None = None, bg: str | None = None, hover_bg: str | None = None, fg: str | None = None) -> None:
        if text is not None:
            self.configure(text=text)
        if bg is not None:
            self._bg = bg
            if not self._disabled:
                self.configure(bg=bg)
        if hover_bg is not None:
            self._hover_bg = hover_bg
        if fg is not None:
            self._fg = fg
            if not self._disabled:
                self.configure(fg=fg)


class DarkModal(tk.Toplevel):
    """Consistent dark-themed modal dialog."""

    def __init__(self, parent: tk.Tk, title: str, width: int = 420) -> None:
        super().__init__(parent)
        self.title(title)
        self.configure(bg=C_BG)
        self.resizable(False, False)
        self.transient(parent)
        self.grab_set()

        self.body = tk.Frame(self, bg=C_BG, padx=22, pady=20)
        self.body.pack(fill="both", expand=True)

        # Center over parent after layout
        self.after(10, lambda: self._center(parent, width))

    def _center(self, parent: tk.Tk, width: int) -> None:
        self.update_idletasks()
        h = max(self.winfo_reqheight(), 180)
        px = parent.winfo_rootx() + (parent.winfo_width() - width) // 2
        py = parent.winfo_rooty() + (parent.winfo_height() - h) // 2
        self.geometry(f"{width}x{h}+{max(40, px)}+{max(40, py)}")


class TemperanceV2App:
    def __init__(self, root: tk.Tk) -> None:
        self.root = root
        self.root.title("Temperance")
        self.root.configure(bg=C_BG)
        self.root.geometry("580x640")
        self.root.minsize(540, 580)

        self._icon_refs: list[Any] = []
        self._active_tab = "overview"
        self._exemptions: list[dict[str, Any]] = []

        self._apply_window_icon()
        self._configure_ttk_theme()
        store.init_db()
        self._exemptions = store.get_exempt_apps()

        self._build_ui()
        self._refresh_status()

        # Background refresh of remote exemptions if already linked
        if store.get_setting("web_api_key", ""):
            threading.Thread(target=self._bg_sync_exemptions, daemon=True).start()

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

    def _load_logo_photo(self, size: int = 36) -> Any | None:
        png_path = ASSETS_DIR / "temperance-128.png"
        if not png_path.exists():
            return None
        try:
            from PIL import Image, ImageTk  # type: ignore

            img = Image.open(png_path).convert("RGBA").resize(
                (size, size), Image.Resampling.LANCZOS
            )
            photo = ImageTk.PhotoImage(img)
            self._icon_refs.append(photo)
            return photo
        except Exception:
            try:
                p64 = ASSETS_DIR / "temperance-64.png"
                if p64.exists():
                    photo = tk.PhotoImage(file=str(p64)).subsample(2, 2)
                    self._icon_refs.append(photo)
                    return photo
            except Exception:
                return None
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
        # Top Header Bar
        header = tk.Frame(self.root, bg=C_CARD, padx=20, pady=14)
        header.pack(fill="x")
        tk.Frame(self.root, bg=C_BORDER, height=1).pack(fill="x")

        brand_left = tk.Frame(header, bg=C_CARD)
        brand_left.pack(side="left", fill="y")

        logo = self._load_logo_photo(36)
        if logo is not None:
            tk.Label(brand_left, image=logo, bg=C_CARD).pack(side="left", padx=(0, 12))

        title_col = tk.Frame(brand_left, bg=C_CARD)
        title_col.pack(side="left")

        title_line = tk.Frame(title_col, bg=C_CARD)
        title_line.pack(anchor="w")
        tk.Label(
            title_line,
            text="Temperance",
            bg=C_CARD,
            fg=C_TEXT,
            font=(FONT_FAMILY, 13, "bold"),
        ).pack(side="left")
        tk.Label(
            title_line,
            text=f"v{CLIENT_VERSION}",
            bg=C_GOLD_DIM,
            fg=C_GOLD,
            font=(FONT_FAMILY, 8, "bold"),
            padx=6,
            pady=1,
        ).pack(side="left", padx=(8, 0))

        tk.Label(
            title_col,
            text="Daily Accountability Logger",
            bg=C_CARD,
            fg=C_TEXT_MUTED,
            font=(FONT_FAMILY, 8),
        ).pack(anchor="w")

        # Live Status Pill (top right)
        self.status_pill = tk.Label(
            header,
            text="● Active Logging",
            bg=C_GREEN_BG,
            fg=C_GREEN,
            font=(FONT_FAMILY, 9, "bold"),
            padx=11,
            pady=5,
        )
        self.status_pill.pack(side="right", anchor="center")

        # Segmented Navigation Tabs
        nav_wrap = tk.Frame(self.root, bg=C_BG, padx=20, pady=12)
        nav_wrap.pack(fill="x")

        tab_bar = tk.Frame(
            nav_wrap,
            bg=C_CARD,
            padx=4,
            pady=4,
            highlightthickness=1,
            highlightbackground=C_BORDER,
        )
        tab_bar.pack(side="left")

        self.tab_overview_btn = tk.Label(
            tab_bar,
            text="Overview",
            font=(FONT_FAMILY, 9, "bold"),
            padx=16,
            pady=6,
            cursor="hand2",
        )
        self.tab_overview_btn.pack(side="left")
        self.tab_overview_btn.bind("<Button-1>", lambda _e: self._switch_tab("overview"))

        self.tab_exempt_btn = tk.Label(
            tab_bar,
            text="Exempt Apps (0)",
            font=(FONT_FAMILY, 9, "bold"),
            padx=16,
            pady=6,
            cursor="hand2",
        )
        self.tab_exempt_btn.pack(side="left", padx=(4, 0))
        self.tab_exempt_btn.bind("<Button-1>", lambda _e: self._switch_tab("exemptions"))

        # Quick Dashboard button on right of tab bar
        PillButton(
            nav_wrap,
            "Open Web Dashboard ↗",
            self._open_dashboard,
            bg=C_CARD,
            hover_bg=C_CARD_ALT,
            fg=C_GOLD,
            border_color=C_BORDER,
            padx=12,
            pady=6,
        ).pack(side="right")

        # Content Container
        self.content_area = tk.Frame(self.root, bg=C_BG, padx=20)
        self.content_area.pack(fill="both", expand=True, pady=(0, 16))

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
            self.tab_overview_btn.configure(bg=C_GOLD, fg=C_BG)
            self.tab_exempt_btn.configure(bg=C_CARD, fg=C_TEXT_MUTED)
        else:
            self.overview_frame.pack_forget()
            self.exempt_frame.pack(fill="both", expand=True)
            self.tab_overview_btn.configure(bg=C_CARD, fg=C_TEXT_MUTED)
            self.tab_exempt_btn.configure(bg=C_GOLD, fg=C_BG)
            self._refresh_running_apps_dropdown()
            self._render_exemptions_list()

    def _card(self, parent: tk.Misc, pady: tuple[int, int] = (0, 12)) -> tk.Frame:
        frame = tk.Frame(
            parent,
            bg=C_CARD,
            padx=16,
            pady=14,
            highlightthickness=1,
            highlightbackground=C_BORDER,
        )
        frame.pack(fill="x", pady=pady)
        return frame

    # ── Overview Tab ─────────────────────────────────────────────────────────

    def _build_overview_tab(self) -> None:
        # 3-Tile KPI Row
        kpi_row = tk.Frame(self.overview_frame, bg=C_BG)
        kpi_row.pack(fill="x", pady=(0, 12))
        for col in range(3):
            kpi_row.columnconfigure(col, weight=1, uniform="kpi")

        self.kpi_link_val = self._make_kpi_tile(kpi_row, 0, "ACCOUNT LINK", "Checking…")
        self.kpi_queue_val = self._make_kpi_tile(kpi_row, 1, "QUEUED EVENTS", "0")
        self.kpi_sync_val = self._make_kpi_tile(kpi_row, 2, "LAST SYNC", "Never")

        # Device & Sync Card
        dev_card = self._card(self.overview_frame)
        top_row = tk.Frame(dev_card, bg=C_CARD)
        top_row.pack(fill="x")

        self.device_title_lbl = tk.Label(
            top_row,
            text=platform.node(),
            bg=C_CARD,
            fg=C_TEXT,
            font=(FONT_FAMILY, 11, "bold"),
        )
        self.device_title_lbl.pack(side="left")

        plat_name = "Windows" if IS_WINDOWS else "Linux"
        tk.Label(
            top_row,
            text=plat_name,
            bg=C_CARD_ALT,
            fg=C_TEXT_MUTED,
            font=(FONT_FAMILY, 8, "bold"),
            padx=8,
            pady=2,
        ).pack(side="right")

        self.device_sub_lbl = tk.Label(
            dev_card,
            text="Quietly logging browser & app activity for your single daily AI review.",
            bg=C_CARD,
            fg=C_TEXT_MUTED,
            font=(FONT_FAMILY, 9),
            anchor="w",
        )
        self.device_sub_lbl.pack(fill="x", pady=(4, 12))

        btn_row = tk.Frame(dev_card, bg=C_CARD)
        btn_row.pack(fill="x")

        self.link_btn = PillButton(
            btn_row,
            "Sign In & Link Device",
            self._open_link_modal,
            bg=C_GOLD,
            hover_bg=C_GOLD_HOVER,
            fg=C_BG,
        )
        self.link_btn.pack(side="left", padx=(0, 8))

        self.sync_btn = PillButton(
            btn_row,
            "Sync Now",
            self._sync_now,
            bg=C_BTN_SEC,
            hover_bg=C_BTN_SEC_HOVER,
            fg=C_TEXT,
            border_color=C_BORDER,
        )
        self.sync_btn.pack(side="left", padx=(0, 8))

        self.audit_btn = PillButton(
            btn_row,
            "Readiness Audit",
            self._run_audit,
            bg=C_BTN_SEC,
            hover_bg=C_BTN_SEC_HOVER,
            fg=C_TEXT,
            border_color=C_BORDER,
        )
        self.audit_btn.pack(side="left")

        # Accountability Control Card
        ctrl_card = self._card(self.overview_frame)
        ctrl_row = tk.Frame(ctrl_card, bg=C_CARD)
        ctrl_row.pack(fill="x")

        ctrl_left = tk.Frame(ctrl_row, bg=C_CARD)
        ctrl_left.pack(side="left", fill="x", expand=True)
        tk.Label(
            ctrl_left,
            text="Voluntary Logging Control",
            bg=C_CARD,
            fg=C_TEXT,
            font=(FONT_FAMILY, 10, "bold"),
        ).pack(anchor="w")
        tk.Label(
            ctrl_left,
            text="You can stop logging anytime — your partner is alerted immediately.",
            bg=C_CARD,
            fg=C_TEXT_MUTED,
            font=(FONT_FAMILY, 8),
        ).pack(anchor="w", pady=(2, 0))

        self.stop_btn = PillButton(
            ctrl_row,
            "End Logging",
            self._toggle_logging,
            bg=C_RED_BTN,
            hover_bg=C_RED_BTN_HOVER,
            fg="#ffffff",
            padx=14,
            pady=7,
        )
        self.stop_btn.pack(side="right", padx=(10, 0))

        # Activity Log Console
        log_card = tk.Frame(
            self.overview_frame,
            bg=C_CARD,
            padx=14,
            pady=12,
            highlightthickness=1,
            highlightbackground=C_BORDER,
        )
        log_card.pack(fill="both", expand=True)

        tk.Label(
            log_card,
            text="ACTIVITY LOG",
            bg=C_CARD,
            fg=C_TEXT_DIM,
            font=(FONT_FAMILY, 8, "bold"),
        ).pack(anchor="w", pady=(0, 6))

        self.log_text = tk.Text(
            log_card,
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
            height=7,
        )
        self.log_text.pack(fill="both", expand=True)
        self._log("Temperance ready. Daily reports & AI settings live on your web dashboard.")

    def _make_kpi_tile(self, parent: tk.Frame, col: int, label: str, value: str) -> tk.Label:
        padx = (0, 6) if col == 0 else ((6, 0) if col == 2 else (3, 3))
        tile = tk.Frame(
            parent,
            bg=C_CARD,
            padx=14,
            pady=12,
            highlightthickness=1,
            highlightbackground=C_BORDER,
        )
        tile.grid(row=0, column=col, sticky="nsew", padx=padx)
        tk.Label(
            tile,
            text=label,
            bg=C_CARD,
            fg=C_TEXT_DIM,
            font=(FONT_FAMILY, 7, "bold"),
        ).pack(anchor="w")
        val_lbl = tk.Label(
            tile,
            text=value,
            bg=C_CARD,
            fg=C_TEXT,
            font=(FONT_FAMILY, 11, "bold"),
        )
        val_lbl.pack(anchor="w", pady=(4, 0))
        return val_lbl

    # ── Exempt Apps Tab ──────────────────────────────────────────────────────

    def _build_exemptions_tab(self) -> None:
        # Partner transparency banner
        banner = tk.Frame(
            self.exempt_frame,
            bg=C_AMBER_BG,
            padx=14,
            pady=10,
            highlightthickness=1,
            highlightbackground="#5c4318",
        )
        banner.pack(fill="x", pady=(0, 12))
        tk.Label(
            banner,
            text="Partner Notification Active",
            bg=C_AMBER_BG,
            fg=C_AMBER,
            font=(FONT_FAMILY, 9, "bold"),
        ).pack(anchor="w")
        tk.Label(
            banner,
            text="Exempted apps skip window titles and on-device OCR. Adding or removing any exemption immediately notifies your accountability partner.",
            bg=C_AMBER_BG,
            fg="#e2cfa0",
            font=(FONT_FAMILY, 8),
            wraplength=500,
            justify="left",
        ).pack(anchor="w", pady=(2, 0))

        # Add Exemption Form Card
        add_card = self._card(self.exempt_frame)
        tk.Label(
            add_card,
            text="Add App / Program Exemption",
            bg=C_CARD,
            fg=C_TEXT,
            font=(FONT_FAMILY, 10, "bold"),
        ).pack(anchor="w", pady=(0, 8))

        # Running app picker row
        pick_row = tk.Frame(add_card, bg=C_CARD)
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
            width=28,
        )
        self.running_combo.pack(side="left", fill="x", expand=True)
        self.running_combo.bind("<<ComboboxSelected>>", self._on_pick_running_app)

        PillButton(
            pick_row,
            "↻",
            self._refresh_running_apps_dropdown,
            bg=C_BTN_SEC,
            hover_bg=C_BTN_SEC_HOVER,
            fg=C_TEXT,
            padx=9,
            pady=4,
        ).pack(side="left", padx=(6, 0))

        # App identifier + Reason inputs
        inputs_row = tk.Frame(add_card, bg=C_CARD)
        inputs_row.pack(fill="x", pady=(0, 10))
        inputs_row.columnconfigure(0, weight=1)
        inputs_row.columnconfigure(1, weight=1)

        col1 = tk.Frame(inputs_row, bg=C_CARD)
        col1.grid(row=0, column=0, sticky="ew", padx=(0, 6))
        tk.Label(col1, text="Process / App Name", bg=C_CARD, fg=C_TEXT_MUTED, font=(FONT_FAMILY, 8)).pack(anchor="w")
        self.exempt_app_entry = tk.Entry(
            col1,
            bg=C_INPUT,
            fg=C_TEXT,
            insertbackground=C_GOLD,
            relief="flat",
            highlightthickness=1,
            highlightbackground=C_BORDER,
            highlightcolor=C_GOLD,
            font=(FONT_FAMILY, 9),
        )
        self.exempt_app_entry.pack(fill="x", ipady=6, pady=(3, 0))

        col2 = tk.Frame(inputs_row, bg=C_CARD)
        col2.grid(row=0, column=1, sticky="ew", padx=(6, 0))
        tk.Label(col2, text="Reason for Partner (optional)", bg=C_CARD, fg=C_TEXT_MUTED, font=(FONT_FAMILY, 8)).pack(anchor="w")
        self.exempt_reason_entry = tk.Entry(
            col2,
            bg=C_INPUT,
            fg=C_TEXT,
            insertbackground=C_GOLD,
            relief="flat",
            highlightthickness=1,
            highlightbackground=C_BORDER,
            highlightcolor=C_GOLD,
            font=(FONT_FAMILY, 9),
        )
        self.exempt_reason_entry.pack(fill="x", ipady=6, pady=(3, 0))

        action_row = tk.Frame(add_card, bg=C_CARD)
        action_row.pack(fill="x")
        self.add_exempt_btn = PillButton(
            action_row,
            "+ Exempt App & Notify Partner",
            self._add_exemption,
            bg=C_GOLD,
            hover_bg=C_GOLD_HOVER,
            fg=C_BG,
        )
        self.add_exempt_btn.pack(side="left")

        self.exempt_msg_lbl = tk.Label(
            action_row,
            text="",
            bg=C_CARD,
            fg=C_TEXT_MUTED,
            font=(FONT_FAMILY, 8),
        )
        self.exempt_msg_lbl.pack(side="left", padx=(10, 0))

        # Active Exemptions List Card
        list_card = tk.Frame(
            self.exempt_frame,
            bg=C_CARD,
            padx=14,
            pady=12,
            highlightthickness=1,
            highlightbackground=C_BORDER,
        )
        list_card.pack(fill="both", expand=True)

        hdr = tk.Frame(list_card, bg=C_CARD)
        hdr.pack(fill="x", pady=(0, 8))
        tk.Label(
            hdr,
            text="ACTIVE EXEMPTIONS",
            bg=C_CARD,
            fg=C_TEXT_DIM,
            font=(FONT_FAMILY, 8, "bold"),
        ).pack(side="left")
        PillButton(
            hdr,
            "Refresh",
            lambda: threading.Thread(target=self._bg_sync_exemptions, daemon=True).start(),
            bg=C_CARD_ALT,
            hover_bg=C_BTN_SEC_HOVER,
            fg=C_TEXT_MUTED,
            padx=10,
            pady=3,
            font=(FONT_FAMILY, 8, "bold"),
        ).pack(side="right")

        # Scrollable canvas for exemption items
        canvas_wrap = tk.Frame(list_card, bg=C_CARD)
        canvas_wrap.pack(fill="both", expand=True)

        self.exempt_canvas = tk.Canvas(
            canvas_wrap,
            bg=C_CARD,
            highlightthickness=0,
        )
        scrollbar = ttk.Scrollbar(
            canvas_wrap,
            orient="vertical",
            command=self.exempt_canvas.yview,
            style="Dark.Vertical.TScrollbar",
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
        self.tab_exempt_btn.configure(text=f"Exempt Apps ({len(self._exemptions)})")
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
            row = tk.Frame(
                self.exempt_list_inner,
                bg=C_INPUT,
                padx=12,
                pady=9,
                highlightthickness=1,
                highlightbackground=C_BORDER_SUBTLE,
            )
            row.pack(fill="x", pady=(0, 6))

            left = tk.Frame(row, bg=C_INPUT)
            left.pack(side="left", fill="x", expand=True)

            top = tk.Frame(left, bg=C_INPUT)
            top.pack(anchor="w")
            disp = str(item.get("display_name") or item.get("app_identifier") or "")
            ident = str(item.get("app_identifier") or "")
            plat = str(item.get("platform") or "all")

            tk.Label(top, text=disp, bg=C_INPUT, fg=C_TEXT, font=(FONT_FAMILY, 9, "bold")).pack(side="left")
            if ident and ident.lower() != disp.lower():
                tk.Label(top, text=f"({ident})", bg=C_INPUT, fg=C_TEXT_DIM, font=(FONT_MONO, 8)).pack(side="left", padx=(6, 0))
            tk.Label(
                top,
                text=plat,
                bg=C_CARD_ALT,
                fg=C_TEXT_MUTED,
                font=(FONT_FAMILY, 7, "bold"),
                padx=6,
                pady=1,
            ).pack(side="left", padx=(8, 0))

            if item.get("high_risk"):
                tk.Label(
                    top,
                    text="Partner Flagged Risk",
                    bg=C_RED_BG,
                    fg=C_RED,
                    font=(FONT_FAMILY, 7, "bold"),
                    padx=6,
                    pady=1,
                ).pack(side="left", padx=(6, 0))

            reason = str(item.get("reason") or "")
            if reason:
                tk.Label(
                    left,
                    text=reason,
                    bg=C_INPUT,
                    fg=C_TEXT_MUTED,
                    font=(FONT_FAMILY, 8),
                ).pack(anchor="w", pady=(2, 0))

            ex_id = item.get("id")
            if ex_id is not None:
                PillButton(
                    row,
                    "Remove",
                    lambda eid=int(ex_id), name=disp: self._remove_exemption(eid, name),
                    bg=C_CARD_ALT,
                    hover_bg=C_RED_BTN,
                    fg=C_TEXT_MUTED,
                    padx=10,
                    pady=4,
                    font=(FONT_FAMILY, 8, "bold"),
                ).pack(side="right", padx=(8, 0))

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

        if stopped:
            self.status_pill.configure(text="● Logging Paused", bg=C_RED_BG, fg=C_RED)
            self.stop_btn.set_style(text="Resume Logging", bg="#0f766e", hover_bg="#0d9488", fg="#ffffff")
        else:
            self.status_pill.configure(text="● Active Logging", bg=C_GREEN_BG, fg=C_GREEN)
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
        self.link_btn.set_style(text="Relink Account" if linked else "Sign In & Link Device")
        self.tab_exempt_btn.configure(text=f"Exempt Apps ({len(store.get_exempt_apps())})")

        self.root.after(5000, self._refresh_status)

    def _open_dashboard(self) -> None:
        base = store.get_setting("web_api_url", DEFAULT_WEB_URL).rstrip("/")
        webbrowser.open(f"{base}/dashboard")

    def _open_link_modal(self) -> None:
        modal = DarkModal(self.root, "Sign In & Link Device", width=410)
        b = modal.body

        tk.Label(b, text="Link Computer to Temperance", bg=C_BG, fg=C_TEXT, font=(FONT_FAMILY, 12, "bold")).pack(anchor="w")
        tk.Label(b, text="Sign in with your Temperance account to sync daily logs.", bg=C_BG, fg=C_TEXT_MUTED, font=(FONT_FAMILY, 8)).pack(anchor="w", pady=(2, 14))

        def _field(label: str, initial: str = "", show: str = "") -> tk.Entry:
            tk.Label(b, text=label, bg=C_BG, fg=C_TEXT_MUTED, font=(FONT_FAMILY, 8)).pack(anchor="w", pady=(6, 2))
            e = tk.Entry(
                b, bg=C_INPUT, fg=C_TEXT, insertbackground=C_GOLD, relief="flat",
                highlightthickness=1, highlightbackground=C_BORDER, highlightcolor=C_GOLD,
                font=(FONT_FAMILY, 9), show=show,
            )
            e.pack(fill="x", ipady=6)
            if initial:
                e.insert(0, initial)
            return e

        email_e = _field("Email")
        pass_e = _field("Password", show="•")
        dev_e = _field("Device Name", initial=store.get_setting("device_name", platform.node()))
        err_lbl = tk.Label(b, text="", bg=C_BG, fg=C_RED, font=(FONT_FAMILY, 8))
        err_lbl.pack(anchor="w", pady=(8, 0))

        btn_row = tk.Frame(b, bg=C_BG)
        btn_row.pack(fill="x", pady=(14, 0))

        def _submit() -> None:
            email = email_e.get().strip()
            pwd = pass_e.get()
            dname = dev_e.get().strip() or platform.node()
            if not email or not pwd:
                err_lbl.configure(text="Email and password are required.")
                return
            submit_btn.set_disabled(True)
            err_lbl.configure(text="Linking device…", fg=C_GOLD)
            base = store.get_setting("web_api_url", DEFAULT_WEB_URL).rstrip("/")

            def _worker() -> None:
                try:
                    resp = requests.post(
                        f"{base}/api/auth/device-link",
                        json={"email": email, "password": pwd, "deviceName": dname},
                        timeout=15,
                    )
                    data = resp.json()
                    if resp.status_code == 200 and data.get("apiKey"):
                        store.set_setting("web_api_url", base)
                        store.set_setting("web_api_key", data["apiKey"])
                        store.set_setting("device_name", dname)

                        def _ok() -> None:
                            modal.destroy()
                            self._log(f"Linked device '{dname}' successfully.")
                            self._refresh_status()
                            threading.Thread(target=self._bg_sync_exemptions, daemon=True).start()

                        self.root.after(0, _ok)
                    else:
                        msg = data.get("error", f"HTTP {resp.status_code}")
                        self.root.after(0, lambda: (submit_btn.set_disabled(False), err_lbl.configure(text=msg, fg=C_RED)))
                except Exception as exc:
                    self.root.after(0, lambda: (submit_btn.set_disabled(False), err_lbl.configure(text=str(exc), fg=C_RED)))

            threading.Thread(target=_worker, daemon=True).start()

        submit_btn = PillButton(btn_row, "Link Device", _submit, bg=C_GOLD, hover_bg=C_GOLD_HOVER, fg=C_BG)
        submit_btn.pack(side="right")
        PillButton(btn_row, "Cancel", modal.destroy, bg=C_BTN_SEC, hover_bg=C_BTN_SEC_HOVER, fg=C_TEXT).pack(side="right", padx=(0, 8))
        email_e.focus_set()

    def _sync_now(self) -> None:
        self.sync_btn.set_disabled(True)
        self._log("Syncing queued events & exemptions…")

        def _worker() -> None:
            n = logger_daemon.sync_queued_events()
            self._exemptions = store.get_exempt_apps()

            def _done() -> None:
                self.sync_btn.set_disabled(False)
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
                for f in audit.get("findings", [])[:6]:
                    self._log(f"  [{f.get('severity', '').upper()}] {f.get('title')}: {f.get('recommendation')}")
                self._log("Full interactive checklist saved to your Web Dashboard.")

            self.root.after(0, _done)

        threading.Thread(target=_worker, daemon=True).start()

    def _toggle_logging(self) -> None:
        stopped = logger_daemon.is_logging_stopped_by_user()
        if stopped:
            store.set_setting("logging_stopped_by_user", "0")
            threading.Thread(target=logger_daemon.notify_logging_state, args=("resume", ""), daemon=True).start()
            self._log("Logging resumed (partner notified).")
            self._refresh_status()
            return

        modal = DarkModal(self.root, "End Logging?", width=430)
        b = modal.body
        tk.Label(b, text="End Activity Logging?", bg=C_BG, fg=C_RED, font=(FONT_FAMILY, 12, "bold")).pack(anchor="w")
        tk.Label(
            b,
            text="Your accountability partner will receive an IMMEDIATE Push and/or Email alert, and this pause will appear in today's daily report.",
            bg=C_BG,
            fg=C_TEXT_MUTED,
            font=(FONT_FAMILY, 9),
            wraplength=380,
            justify="left",
        ).pack(anchor="w", pady=(6, 12))

        tk.Label(b, text="Optional note for your partner:", bg=C_BG, fg=C_TEXT_MUTED, font=(FONT_FAMILY, 8)).pack(anchor="w")
        reason_e = tk.Entry(
            b, bg=C_INPUT, fg=C_TEXT, insertbackground=C_GOLD, relief="flat",
            highlightthickness=1, highlightbackground=C_BORDER, highlightcolor=C_GOLD,
            font=(FONT_FAMILY, 9),
        )
        reason_e.pack(fill="x", ipady=6, pady=(4, 14))

        row = tk.Frame(b, bg=C_BG)
        row.pack(fill="x")

        def _confirm() -> None:
            reason = reason_e.get().strip()
            modal.destroy()
            store.set_setting("logging_stopped_by_user", "1")
            threading.Thread(target=logger_daemon.notify_logging_state, args=("stop_by_user", reason), daemon=True).start()
            self._log("Logging ended. Immediate alert sent to partner.")
            self._refresh_status()

        PillButton(row, "End Logging & Alert Partner", _confirm, bg=C_RED_BTN, hover_bg=C_RED_BTN_HOVER, fg="#ffffff").pack(side="right")
        PillButton(row, "Cancel", modal.destroy, bg=C_BTN_SEC, hover_bg=C_BTN_SEC_HOVER, fg=C_TEXT).pack(side="right", padx=(0, 8))


def main() -> None:
    root = tk.Tk(className="Temperance")
    TemperanceV2App(root)
    root.mainloop()


if __name__ == "__main__":
    main()
