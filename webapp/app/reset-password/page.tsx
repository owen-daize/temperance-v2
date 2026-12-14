"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { TemperanceLogo } from "@/components/TemperanceLogo";

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--bg)" }}>
        <p style={{ color: "var(--text-muted)" }}>Loading...</p>
      </div>
    }>
      <ResetPasswordForm />
    </Suspense>
  );
}

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  // If no token, show "request reset" form. If token, show "set new password" form.

  async function handleRequestReset(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (res.ok) {
        setSuccess("If that email exists, a reset link has been sent. Check your inbox.");
      } else {
        const data = await res.json();
        setError(data.error || "Something went wrong");
      }
    } catch {
      setError("Network error.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (res.ok) {
        setSuccess("Password reset! Redirecting to sign in...");
        setTimeout(() => router.push("/login"), 2000);
      } else {
        setError(data.error || "Something went wrong");
      }
    } catch {
      setError("Network error.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={pageStyle}>
      <div style={cardStyle}>
        <div style={{ marginBottom: 16 }}>
          <button onClick={() => router.push("/login")} style={linkBtn}>
            &larr; Back to sign in
          </button>
        </div>

        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <div style={{ display: "flex", justifyContent: "center" }}><TemperanceLogo size={44} /></div>
          <h1 style={{ fontSize: "1.4em", color: "var(--text)", margin: "8px 0 4px" }}>
            {token ? "Set New Password" : "Reset Password"}
          </h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9em" }}>
            {token ? "Enter your new password below." : "Enter your email and we'll send you a reset link."}
          </p>
        </div>

        {!token ? (
          <form onSubmit={handleRequestReset}>
            <label style={labelStyle}>Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              style={inputStyle}
              placeholder="you@example.com"
            />
            {error && <p style={{ color: "#c00", fontSize: "0.9em", margin: "8px 0" }}>{error}</p>}
            {success && <p style={{ color: "#166534", fontSize: "0.9em", margin: "8px 0" }}>{success}</p>}
            <button type="submit" disabled={loading} style={{
              ...btnPrimary,
              opacity: loading ? 0.6 : 1,
            }}>
              {loading ? "Sending..." : "Send Reset Link"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleResetPassword}>
            <label style={labelStyle}>New Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              style={inputStyle}
              placeholder="At least 8 characters"
            />
            <label style={labelStyle}>Confirm New Password</label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              style={inputStyle}
            />
            {error && <p style={{ color: "#c00", fontSize: "0.9em", margin: "8px 0" }}>{error}</p>}
            {success && <p style={{ color: "#166534", fontSize: "0.9em", margin: "8px 0" }}>{success}</p>}
            <button type="submit" disabled={loading} style={{
              ...btnPrimary,
              opacity: loading ? 0.6 : 1,
            }}>
              {loading ? "Resetting..." : "Reset Password"}
            </button>
          </form>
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
  maxWidth: 420,
  width: "100%",
  border: "1px solid var(--border)",
  boxShadow: "0 8px 32px var(--shadow)",
};

const labelStyle: React.CSSProperties = {
  display: "block",
  fontSize: "0.85em",
  color: "var(--text-muted)",
  marginBottom: 4,
  marginTop: 14,
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "10px 12px",
  border: "1px solid var(--input-border)",
  borderRadius: 6,
  fontSize: "1em",
  fontFamily: "inherit",
  boxSizing: "border-box",
  background: "var(--bg-input)",
  color: "var(--text)",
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
  marginTop: 20,
  fontWeight: 600,
};

const linkBtn: React.CSSProperties = {
  background: "none",
  border: "none",
  color: "#c9a84c",
  cursor: "pointer",
  fontFamily: "inherit",
  fontSize: "0.85em",
  padding: 0,
  textDecoration: "underline",
};
