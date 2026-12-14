"""
Temperance v2 — Unified Minimal Cross-Platform Desktop UI (Linux & Windows).

Replaces the 6,200-line v1 desktop GUI with a single clean status & setup window
(identical on Linux and Windows). All daily reports, AI strictness tiers, custom
prompts, partner feedback, and notification settings live in the web dashboard.

Capabilities:
  - Sign in & link this device to your Temperance account (`/api/auth/device-link`)
  - View live logging status & last sync timestamp
  - Run the optional First-Time Device Readiness Audit (`/api/v2/audit`)
  - Open the Temperance web dashboard
  - Voluntarily End Logging (with immediate partner alert) or Resume Logging
"""

from __future__ import annotations

import platform
import threading
import tkinter as tk
from tkinter import messagebox, simpledialog, ttk
import webbrowser

import requests

from desktop import CLIENT_VERSION, audit_scanner, logger_daemon, store

DEFAULT_WEB_URL = "https://temperance-app.vercel.app"


class TemperanceV2App:
    def __init__(self, root: tk.Tk) -> None:
        self.root = root
        self.root.title(f"Temperance v{CLIENT_VERSION}")
        self.root.geometry("480x500")
        self.root.resizable(False, False)

        store.init_db()
        self._build_ui()
        self._refresh_status()

    def _build_ui(self) -> None:
        outer = ttk.Frame(self.root, padding=20)
        outer.pack(fill="both", expand=True)

        ttk.Label(
            outer,
            text="Temperance — Daily Accountability Logger",
            font=("Georgia", 14, "bold"),
        ).pack(anchor="w")

        ttk.Label(
            outer,
            text="Quiet daily logging with a single high-reasoning daily AI review.",
            foreground="#666666",
        ).pack(anchor="w", pady=(2, 16))

        # Status card
        status_frame = ttk.LabelFrame(outer, text="Device Status", padding=12)
        status_frame.pack(fill="x", pady=(0, 14))

        self.status_lbl = ttk.Label(status_frame, text="Checking…", font=("TkDefaultFont", 10, "bold"))
        self.status_lbl.pack(anchor="w")

        self.meta_lbl = ttk.Label(status_frame, text="", foreground="#555555")
        self.meta_lbl.pack(anchor="w", pady=(4, 0))

        # Account linking section
        link_frame = ttk.LabelFrame(outer, text="Account Link", padding=12)
        link_frame.pack(fill="x", pady=(0, 14))

        self.link_lbl = ttk.Label(link_frame, text="")
        self.link_lbl.pack(anchor="w", pady=(0, 8))

        btn_row = ttk.Frame(link_frame)
        btn_row.pack(fill="x")
        ttk.Button(btn_row, text="Sign In & Link Device", command=self._link_device_dialog).pack(
            side="left", padx=(0, 8)
        )
        ttk.Button(btn_row, text="Sync Now", command=self._sync_now).pack(side="left")

        # Actions section
        act_frame = ttk.LabelFrame(outer, text="Actions", padding=12)
        act_frame.pack(fill="x", pady=(0, 14))

        ttk.Button(
            act_frame,
            text="Open Web Dashboard (Reports & AI Settings)",
            command=self._open_dashboard,
        ).pack(fill="x", pady=(0, 8))

        self.audit_btn = ttk.Button(
            act_frame,
            text="Run First-Time Readiness & Circumvention Audit",
            command=self._run_audit,
        )
        self.audit_btn.pack(fill="x", pady=(0, 8))

        self.stop_btn = ttk.Button(
            act_frame,
            text="End Logging (Alerts Partner Immediately)",
            command=self._toggle_logging,
        )
        self.stop_btn.pack(fill="x")

        # Feedback log box
        self.log_text = tk.Text(outer, height=6, state="disabled", wrap="word")
        self.log_text.pack(fill="both", expand=True)

    def _log(self, msg: str) -> None:
        self.log_text.configure(state="normal")
        self.log_text.insert("end", msg + "\n")
        self.log_text.see("end")
        self.log_text.configure(state="disabled")

    def _refresh_status(self) -> None:
        linked = bool(store.get_setting("web_api_key", ""))
        stopped = logger_daemon.is_logging_stopped_by_user()
        last_sync = store.get_setting("last_sync_at", "Never")
        queued = store.pending_count()
        dev_name = store.get_setting("device_name", platform.node())

        if stopped:
            self.status_lbl.configure(text="Logging Stopped by User (Partner Alerted)", foreground="#b91c1c")
            self.stop_btn.configure(text="Resume Logging")
        else:
            self.status_lbl.configure(text="Active Logging", foreground="#166534")
            self.stop_btn.configure(text="End Logging (Alerts Partner Immediately)")

        self.meta_lbl.configure(
            text=f"Device: {dev_name} · Queued events: {queued} · Last sync: {last_sync[:19]}"
        )
        self.link_lbl.configure(
            text="Linked to Temperance web account." if linked else "Not linked yet — sign in to sync daily logs."
        )
        self.root.after(5000, self._refresh_status)

    def _open_dashboard(self) -> None:
        base = store.get_setting("web_api_url", DEFAULT_WEB_URL).rstrip("/")
        webbrowser.open(f"{base}/dashboard")

    def _link_device_dialog(self) -> None:
        base = store.get_setting("web_api_url", DEFAULT_WEB_URL).rstrip("/")
        email = simpledialog.askstring("Sign In", "Temperance account email:", parent=self.root)
        if not email:
            return
        password = simpledialog.askstring("Sign In", "Password:", show="*", parent=self.root)
        if not password:
            return
        device_name = simpledialog.askstring(
            "Device Name",
            "Name for this computer:",
            initialvalue=platform.node(),
            parent=self.root,
        ) or platform.node()

        def _worker() -> None:
            try:
                resp = requests.post(
                    f"{base}/api/auth/device-link",
                    json={"email": email.strip(), "password": password, "deviceName": device_name.strip()},
                    timeout=15,
                )
                data = resp.json()
                if resp.status_code == 200 and data.get("apiKey"):
                    store.set_setting("web_api_url", base)
                    store.set_setting("web_api_key", data["apiKey"])
                    store.set_setting("device_name", device_name.strip())
                    self.root.after(0, lambda: self._log(f"Linked device '{device_name}' successfully."))
                else:
                    err = data.get("error", f"HTTP {resp.status_code}")
                    self.root.after(0, lambda: messagebox.showerror("Link Failed", err))
            except Exception as e:
                self.root.after(0, lambda: messagebox.showerror("Link Failed", str(e)))

        threading.Thread(target=_worker, daemon=True).start()

    def _sync_now(self) -> None:
        def _worker() -> None:
            n = logger_daemon.sync_queued_events()
            self.root.after(0, lambda: self._log(f"Synced {n} queued event(s)."))

        threading.Thread(target=_worker, daemon=True).start()

    def _run_audit(self) -> None:
        self.audit_btn.configure(state="disabled")
        self._log("Running read-only device readiness scan…")

        def _worker() -> None:
            res = audit_scanner.run_and_upload_audit()
            def _done() -> None:
                self.audit_btn.configure(state="normal")
                if not res.get("ok"):
                    self._log(f"Audit failed: {res.get('error')}")
                    return
                audit = res.get("audit", {})
                self._log(
                    f"Audit complete — readiness: {audit.get('overall_readiness', 'unknown')}. "
                    f"{audit.get('summary', '')}"
                )
                for f in audit.get("findings", [])[:6]:
                    self._log(f"  [{f.get('severity','').upper()}] {f.get('title')}: {f.get('recommendation')}")
                self._log("View full interactive checklist on the Web Dashboard.")
            self.root.after(0, _done)

        threading.Thread(target=_worker, daemon=True).start()

    def _toggle_logging(self) -> None:
        stopped = logger_daemon.is_logging_stopped_by_user()
        if not stopped:
            confirm = messagebox.askyesno(
                "End Logging?",
                "Are you sure you want to stop Temperance activity logging on this device?\n\n"
                "Your accountability partner will receive an IMMEDIATE alert via Push and/or Email, "
                "and this stop will be noted in today's daily report.",
            )
            if not confirm:
                return
            reason = simpledialog.askstring(
                "Optional Note for Partner",
                "Optional reason for stopping logging:",
                parent=self.root,
            ) or ""
            store.set_setting("logging_stopped_by_user", "1")
            threading.Thread(
                target=logger_daemon.notify_logging_state,
                args=("stop_by_user", reason),
                daemon=True,
            ).start()
            self._log("Logging ended. Immediate alert sent to partner.")
        else:
            store.set_setting("logging_stopped_by_user", "0")
            threading.Thread(
                target=logger_daemon.notify_logging_state,
                args=("resume", ""),
                daemon=True,
            ).start()
            self._log("Logging resumed.")
        self._refresh_status()


def main() -> None:
    root = tk.Tk()
    TemperanceV2App(root)
    root.mainloop()


if __name__ == "__main__":
    main()
