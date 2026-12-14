"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TemperanceLogo } from "@/components/TemperanceLogo";

interface Health {
  tursoConnected: boolean;
  aiKeyConfigured: boolean;
  defaultAiModel: string;
  smtpConfigured: boolean;
  vapidConfigured: boolean;
  encryptionConfigured: boolean;
  cronSecretConfigured: boolean;
}

interface Metrics {
  totalUsers: number;
  activeDevices24h: number;
  unreviewedEvents: number;
  reportsToday: number;
  reportsLast7d: number;
}

interface UserRow {
  id: number;
  email: string;
  role: string;
  createdAt: string;
  deviceCount: number;
  aiTier: string;
  managedEnabled: boolean;
}

export default function AdminClient({
  currentUser,
  health,
  metrics,
  users: initialUsers,
}: {
  currentUser: { id: number; email: string; role: string };
  health: Health;
  metrics: Metrics;
  users: UserRow[];
}) {
  const router = useRouter();
  const [users, setUsers] = useState<UserRow[]>(initialUsers);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [msg, setMsg] = useState("");

  async function toggleManaged(u: UserRow) {
    setBusyId(u.id);
    setMsg("");
    try {
      const next = !u.managedEnabled;
      const res = await fetch("/api/admin/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: u.id, managedEnabled: next }),
      });
      if (res.ok) {
        setUsers((prev) =>
          prev.map((row) =>
            row.id === u.id
              ? { ...row, managedEnabled: next, aiTier: next ? "managed" : "byok" }
              : row
          )
        );
        setMsg(
          `Updated ${u.email}: Managed Gemini ${next ? "enabled" : "disabled (BYOK only)"}.`
        );
      } else {
        const d = await res.json().catch(() => ({}));
        setMsg(`Error: ${d.error || "Failed to update plan"}`);
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)" }}>
      <header
        style={{
          background: "var(--header-bg)",
          color: "#fff",
          padding: "16px 24px",
          borderBottom: "1px solid rgba(201,168,76,0.25)",
        }}
      >
        <div
          style={{
            maxWidth: 1020,
            margin: "0 auto",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: "1.2em", fontWeight: 600 }}>
              <TemperanceLogo size={28} /> Temperance Ops
            </div>
            <div style={{ fontSize: "0.82em", color: "rgba(255,255,255,0.6)" }}>
              Pipeline Health &amp; Managed AI Plan Access (zero user content visible)
            </div>
          </div>
          <button
            onClick={() => router.push("/dashboard")}
            style={{
              padding: "7px 14px",
              borderRadius: 8,
              border: "1px solid rgba(255,255,255,0.25)",
              background: "rgba(255,255,255,0.08)",
              color: "#fff",
              fontFamily: "inherit",
              cursor: "pointer",
            }}
          >
            Back to Dashboard
          </button>
        </div>
      </header>

      <main style={{ maxWidth: 1020, margin: "0 auto", padding: "28px 24px 64px", display: "flex", flexDirection: "column", gap: 20 }}>
        {/* Aggregate Pipeline Metrics */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
            gap: 14,
          }}
        >
          <StatCard label="Accounts" value={metrics.totalUsers} />
          <StatCard label="Active Devices (24h)" value={metrics.activeDevices24h} />
          <StatCard label="Queued Raw Events" value={metrics.unreviewedEvents} />
          <StatCard label="Reports Today" value={metrics.reportsToday} />
          <StatCard label="Reports (7 days)" value={metrics.reportsLast7d} />
        </div>

        {/* Service Wiring Checks */}
        <div style={cardStyle}>
          <h2 style={{ marginTop: 0, fontWeight: 400 }}>Bridge Health (Logger &rarr; AI &rarr; Alert)</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
            <CheckPill label="Turso Database" ok={health.tursoConnected} />
            <CheckPill label={`Managed Gemini (${health.defaultAiModel})`} ok={health.aiKeyConfigured} />
            <CheckPill label="Email Delivery (SMTP)" ok={health.smtpConfigured} />
            <CheckPill label="Web Push (VAPID)" ok={health.vapidConfigured} />
            <CheckPill label="At-Rest Encryption" ok={health.encryptionConfigured} />
            <CheckPill label="Daily Cron Secret" ok={health.cronSecretConfigured} />
          </div>
        </div>

        {/* Managed AI Plan Toggles */}
        <div style={cardStyle}>
          <h2 style={{ marginTop: 0, fontWeight: 400 }}>Managed AI Plan Access</h2>
          <p style={{ color: "var(--text-muted)", marginTop: -6 }}>
            Free accounts run on Bring-Your-Own-Key (BYOK). Toggle Managed Gemini access for paid
            accounts here. Signed in as <strong>{currentUser.email}</strong> ({currentUser.role}).
          </p>

          {msg && (
            <div style={{ padding: "10px 14px", borderRadius: 8, background: "rgba(201,168,76,0.12)", marginBottom: 14 }}>
              {msg}
            </div>
          )}

          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.95em" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border)", textAlign: "left", color: "var(--text-muted)" }}>
                  <th style={{ padding: "8px 10px" }}>Account</th>
                  <th style={{ padding: "8px 10px" }}>Role</th>
                  <th style={{ padding: "8px 10px" }}>Devices</th>
                  <th style={{ padding: "8px 10px" }}>AI Mode</th>
                  <th style={{ padding: "8px 10px" }}>Managed Gemini</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} style={{ borderBottom: "1px solid var(--border-light)" }}>
                    <td style={{ padding: "10px" }}>{u.email}</td>
                    <td style={{ padding: "10px", textTransform: "capitalize" }}>{u.role}</td>
                    <td style={{ padding: "10px" }}>{u.deviceCount}</td>
                    <td style={{ padding: "10px", textTransform: "uppercase", fontSize: "0.85em" }}>
                      {u.aiTier}
                    </td>
                    <td style={{ padding: "10px" }}>
                      <button
                        disabled={busyId === u.id}
                        onClick={() => toggleManaged(u)}
                        style={{
                          padding: "5px 12px",
                          borderRadius: 7,
                          border: `1px solid ${u.managedEnabled ? "#166534" : "var(--border)"}`,
                          background: u.managedEnabled ? "#ecfdf5" : "transparent",
                          color: u.managedEnabled ? "#166534" : "var(--text)",
                          fontFamily: "inherit",
                          cursor: "pointer",
                        }}
                      >
                        {busyId === u.id
                          ? "Updating…"
                          : u.managedEnabled
                          ? "Enabled (Click to Revoke)"
                          : "Free BYOK (Enable Managed)"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div style={{ ...cardStyle, padding: "16px 18px" }}>
      <div style={{ fontSize: "0.82em", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
        {label}
      </div>
      <div style={{ fontSize: "1.9em", fontWeight: 600, marginTop: 4 }}>{value}</div>
    </div>
  );
}

function CheckPill({ label, ok }: { label: string; ok: boolean }) {
  return (
    <div
      style={{
        padding: "10px 12px",
        borderRadius: 8,
        border: `1px solid ${ok ? "#86efac" : "#fca5a5"}`,
        background: ok ? "#ecfdf5" : "#fef2f2",
        color: ok ? "#166534" : "#991b1b",
        fontSize: "0.9em",
      }}
    >
      <strong>{ok ? "OK" : "MISSING"}</strong> &middot; {label}
    </div>
  );
}

const cardStyle: React.CSSProperties = {
  background: "var(--bg-card)",
  border: "1px solid var(--border)",
  borderRadius: 12,
  padding: "20px 22px",
  boxShadow: "0 2px 12px var(--shadow)",
};
