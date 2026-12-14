"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TemperanceLogo } from "@/components/TemperanceLogo";

interface Invite {
  id: number;
  from_email: string;
  status: string;
  created_at: string;
}

interface Props {
  user: { email: string; role: string } | null;
  invites: Invite[];
  inviteEmail: string;
}

export default function InviteClient({ user, invites: initialInvites, inviteEmail }: Props) {
  const router = useRouter();
  const [invites, setInvites] = useState<Invite[]>(initialInvites);
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleAccept(inviteId: number) {
    setActionLoading(inviteId);
    setError("");
    setSuccess("");
    try {
      const res = await fetch("/api/partner/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to accept invite");
        return;
      }
      setSuccess("Invite accepted! Switching to partner dashboard...");
      setInvites((prev) => prev.filter((i) => i.id !== inviteId));
      setTimeout(() => window.location.href = "/dashboard", 1500);
    } catch {
      setError("Network error");
    } finally {
      setActionLoading(null);
    }
  }

  async function handleDecline(inviteId: number) {
    setActionLoading(inviteId);
    setError("");
    setSuccess("");
    try {
      const res = await fetch("/api/partner/decline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to decline invite");
        return;
      }
      setSuccess("Invite declined.");
      setInvites((prev) => prev.filter((i) => i.id !== inviteId));
    } catch {
      setError("Network error");
    } finally {
      setActionLoading(null);
    }
  }

  // Not logged in — show login/register options
  if (!user) {
    const redirectParam = encodeURIComponent("/invite" + (inviteEmail ? `?email=${encodeURIComponent(inviteEmail)}` : ""));
    const loginUrl = `/login?redirect=${redirectParam}` + (inviteEmail ? `&email=${encodeURIComponent(inviteEmail)}` : "");
    const registerUrl = `/login?redirect=${redirectParam}&mode=register` + (inviteEmail ? `&email=${encodeURIComponent(inviteEmail)}` : "");

    return (
      <div style={pageStyle}>
        <div style={cardStyle}>
          <div style={{ textAlign: "center", marginBottom: 24 }}>
            <div style={{ display: "flex", justifyContent: "center" }}><TemperanceLogo size={44} /></div>
            <h1 style={{ fontSize: "1.4em", color: "var(--text)", margin: "8px 0 4px" }}>Partner Invite</h1>
            <p style={{ color: "var(--text-muted)", fontSize: "0.95em", marginTop: 8 }}>
              You&apos;ve been invited to be an accountability partner on Temperance.
            </p>
            {inviteEmail && (
              <p style={{ color: "var(--text-muted)", fontSize: "0.9em", marginTop: 4 }}>
                Invite sent to: <strong style={{ color: "var(--text)" }}>{inviteEmail}</strong>
              </p>
            )}
          </div>

          <p style={{ color: "var(--text-muted)", fontSize: "0.9em", textAlign: "center", marginBottom: 24 }}>
            Sign in or create an account to respond to this invite.
          </p>

          <button
            onClick={() => router.push(loginUrl)}
            style={{ ...btnPrimary, marginTop: 0 }}
          >
            Sign In
          </button>

          <button
            onClick={() => router.push(registerUrl)}
            style={{ ...btnSecondary, marginTop: 12 }}
          >
            Create Account
          </button>

          <div style={{ marginTop: 24, textAlign: "center" }}>
            <button onClick={() => router.push("/")} style={linkBtn}>
              &larr; Back to home
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Logged in — show pending invites
  return (
    <div style={pageStyle}>
      <div style={cardStyle}>
        <div style={{ marginBottom: 16 }}>
          <button onClick={() => router.push("/dashboard")} style={{
            ...linkBtn,
            fontSize: "0.85em",
            color: "var(--text-muted)",
          }}>
            &larr; Back to dashboard
          </button>
        </div>

        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <div style={{ display: "flex", justifyContent: "center" }}><TemperanceLogo size={44} /></div>
          <h1 style={{ fontSize: "1.4em", color: "var(--text)", margin: "8px 0 4px" }}>Partner Invites</h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9em" }}>
            Signed in as <strong style={{ color: "var(--text)" }}>{user.email}</strong>
          </p>
        </div>

        {error && (
          <div style={{
            padding: "10px 14px",
            background: "#fde8e8",
            borderRadius: 8,
            color: "#8b0000",
            fontSize: "0.9em",
            marginBottom: 16,
            border: "1px solid #f5c6c6",
          }}>
            {error}
          </div>
        )}

        {success && (
          <div style={{
            padding: "10px 14px",
            background: "#dcfce7",
            borderRadius: 8,
            color: "#166534",
            fontSize: "0.9em",
            marginBottom: 16,
            border: "1px solid #bbf7d0",
          }}>
            {success}
          </div>
        )}

        {invites.length === 0 && !success ? (
          <div style={{
            textAlign: "center",
            padding: "32px 16px",
            color: "var(--text-muted)",
          }}>
            <p style={{ fontSize: "1.1em", marginBottom: 8 }}>No pending invites</p>
            <p style={{ fontSize: "0.85em" }}>
              There are no pending partner invites for your account.
              <span> Make sure you&apos;re signed in with the email address the invite was sent to.</span>
            </p>
          </div>
        ) : (
          <div>
            {invites.map((invite) => (
              <div key={invite.id} style={{
                border: "1px solid var(--border)",
                borderRadius: 12,
                padding: "20px",
                marginBottom: 12,
                background: "var(--bg)",
              }}>
                <p style={{ margin: "0 0 4px", color: "var(--text)", fontSize: "1em" }}>
                  <strong>{invite.from_email}</strong> wants you to be their accountability partner.
                </p>
                <p style={{ margin: "0 0 16px", color: "var(--text-muted)", fontSize: "0.85em" }}>
                  Sent {new Date(invite.created_at).toLocaleDateString()}
                </p>

                <div style={{ display: "flex", gap: 10 }}>
                  <button
                    onClick={() => handleAccept(invite.id)}
                    disabled={actionLoading !== null}
                    style={{
                      ...btnAccept,
                      opacity: actionLoading !== null ? 0.6 : 1,
                      flex: 1,
                    }}
                  >
                    {actionLoading === invite.id ? "..." : "Accept"}
                  </button>
                  <button
                    onClick={() => handleDecline(invite.id)}
                    disabled={actionLoading !== null}
                    style={{
                      ...btnDecline,
                      opacity: actionLoading !== null ? 0.6 : 1,
                      flex: 1,
                    }}
                  >
                    {actionLoading === invite.id ? "..." : "Decline"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const pageStyle: React.CSSProperties = {
  minHeight: "100vh",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "24px",
  background: "var(--bg)",
};

const cardStyle: React.CSSProperties = {
  background: "var(--bg-card)",
  borderRadius: 16,
  padding: "40px 36px",
  maxWidth: 480,
  width: "100%",
  border: "1px solid var(--border)",
  boxShadow: "0 8px 32px var(--shadow)",
};

const btnPrimary: React.CSSProperties = {
  width: "100%",
  padding: "12px",
  background: "#c9a84c",
  color: "#1a1a2e",
  border: "none",
  borderRadius: 8,
  fontSize: "1em",
  fontFamily: "inherit",
  cursor: "pointer",
  fontWeight: 600,
};

const btnSecondary: React.CSSProperties = {
  width: "100%",
  padding: "12px",
  background: "transparent",
  color: "#c9a84c",
  border: "1px solid #c9a84c",
  borderRadius: 8,
  fontSize: "1em",
  fontFamily: "inherit",
  cursor: "pointer",
  fontWeight: 600,
};

const btnAccept: React.CSSProperties = {
  padding: "10px 20px",
  background: "#166534",
  color: "white",
  border: "none",
  borderRadius: 8,
  fontSize: "0.95em",
  fontFamily: "inherit",
  cursor: "pointer",
  fontWeight: 600,
};

const btnDecline: React.CSSProperties = {
  padding: "10px 20px",
  background: "transparent",
  color: "#c00",
  border: "1px solid #c00",
  borderRadius: 8,
  fontSize: "0.95em",
  fontFamily: "inherit",
  cursor: "pointer",
  fontWeight: 600,
};

const linkBtn: React.CSSProperties = {
  background: "none",
  border: "none",
  color: "#c9a84c",
  cursor: "pointer",
  fontFamily: "inherit",
  fontSize: "inherit",
  padding: 0,
  textDecoration: "underline",
};
