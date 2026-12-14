"use client";

import { Suspense, useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { TemperanceLogo } from "@/components/TemperanceLogo";

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div style={pageStyle}>
        <div style={cardStyle}>
          <div style={{ textAlign: "center" }}>
            <div style={{ display: "flex", justifyContent: "center" }}><TemperanceLogo size={44} /></div>
            <h1 style={{ fontSize: "1.4em", color: "var(--text)", margin: "8px 0 16px" }}>Temperance</h1>
            <p style={{ color: "var(--text-muted)" }}>Loading...</p>
          </div>
        </div>
      </div>
    }>
      <LoginContent />
    </Suspense>
  );
}

function LoginContent() {
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get("redirect") || "/dashboard";
  const prefillEmail = searchParams.get("email") || "";
  const startMode = searchParams.get("mode"); // "register" to start in register mode

  const [email, setEmail] = useState(prefillEmail);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isRegister, setIsRegister] = useState(startMode === "register");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Email verification state
  const [pendingVerification, setPendingVerification] = useState(false);
  const [verifyCode, setVerifyCode] = useState("");
  const [pendingUserId, setPendingUserId] = useState<number | null>(null);

  const router = useRouter();

  // Sync prefill email from query params on mount
  useEffect(() => {
    if (prefillEmail && !email) {
      setEmail(prefillEmail);
    }
  }, [prefillEmail]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (isRegister && password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    if (isRegister && password.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }

    setLoading(true);

    try {
      const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";
      const body: any = { email, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Something went wrong");
        return;
      }

      if (isRegister && data.requireVerification) {
        setPendingVerification(true);
        setPendingUserId(data.userId);
        return;
      }

      router.push(redirectTo);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: pendingUserId, code: verifyCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Invalid code");
        return;
      }
      router.push(redirectTo);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResendCode() {
    setError("");
    try {
      const res = await fetch("/api/auth/verify", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: pendingUserId }),
      });
      const data = await res.json();
      if (res.ok) {
        setError("New code sent! Check your email.");
      } else {
        setError(data.error || "Failed to resend");
      }
    } catch {
      setError("Network error.");
    }
  }

  if (pendingVerification) {
    return (
      <div style={pageStyle}>
        <div style={cardStyle}>
          <div style={{ textAlign: "center", marginBottom: 24 }}>
            <div style={{ display: "flex", justifyContent: "center" }}><TemperanceLogo size={44} /></div>
            <h1 style={{ fontSize: "1.4em", color: "var(--text)", margin: "8px 0 4px" }}>Verify Your Email</h1>
            <p style={{ color: "var(--text-muted)", fontSize: "0.9em" }}>
              We sent a 6-digit code to <strong>{email}</strong>
            </p>
          </div>

          <form onSubmit={handleVerify}>
            <label style={labelStyle}>Verification Code</label>
            <input
              type="text"
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              maxLength={6}
              required
              style={{
                ...inputStyle,
                textAlign: "center",
                fontSize: "1.6em",
                letterSpacing: "0.3em",
                padding: "12px",
              }}
            />

            {error && (
              <p style={{
                fontSize: "0.9em",
                margin: "8px 0",
                color: error.includes("sent") ? "#166534" : "#c00",
              }}>{error}</p>
            )}

            <button type="submit" disabled={loading || verifyCode.length < 6} style={{
              ...btnPrimary,
              opacity: loading || verifyCode.length < 6 ? 0.6 : 1,
            }}>
              {loading ? "Verifying..." : "Verify Email"}
            </button>
          </form>

          <p style={{ textAlign: "center", marginTop: 16, fontSize: "0.9em", color: "var(--text-muted)" }}>
            Didn&apos;t receive it?{" "}
            <button onClick={handleResendCode} style={linkBtn}>Resend code</button>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={pageStyle}>
      <div style={cardStyle}>
        {/* Back to home */}
        <div style={{ marginBottom: 16 }}>
          <button onClick={() => router.push("/")} style={{
            ...linkBtn,
            fontSize: "0.85em",
            color: "var(--text-muted)",
          }}>
            &larr; Back to home
          </button>
        </div>

        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <div style={{ display: "flex", justifyContent: "center" }}><TemperanceLogo size={44} /></div>
          <h1 style={{ fontSize: "1.5em", color: "var(--text)", margin: "8px 0 4px" }}>Temperance</h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9em" }}>
            {isRegister ? "Create your account" : "Sign in to your account"}
          </p>
        </div>

        <form onSubmit={handleSubmit}>
          <label style={labelStyle}>Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            style={inputStyle}
            placeholder="you@example.com"
          />

          <label style={labelStyle}>Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            style={inputStyle}
            placeholder={isRegister ? "At least 8 characters" : ""}
          />

          {isRegister && (
            <>
              <label style={labelStyle}>Confirm Password</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                style={inputStyle}
              />
            </>
          )}

          {error && (
            <p style={{ color: "#c00", fontSize: "0.9em", margin: "8px 0" }}>{error}</p>
          )}

          <button type="submit" disabled={loading} style={{
            ...btnPrimary,
            opacity: loading ? 0.6 : 1,
          }}>
            {loading ? "Please wait..." : isRegister ? "Create Account" : "Sign In"}
          </button>
        </form>

        {!isRegister && (
          <p style={{ textAlign: "center", marginTop: 12, fontSize: "0.85em" }}>
            <button onClick={() => router.push("/reset-password")} style={linkBtn}>
              Forgot your password?
            </button>
          </p>
        )}

        <div style={{
          marginTop: 16,
          paddingTop: 16,
          borderTop: "1px solid var(--border)",
          textAlign: "center",
          fontSize: "0.9em",
          color: "var(--text-muted)",
        }}>
          {isRegister ? "Already have an account? " : "Need an account? "}
          <button
            onClick={() => { setIsRegister(!isRegister); setError(""); setConfirmPassword(""); }}
            style={linkBtn}
          >
            {isRegister ? "Sign in" : "Register"}
          </button>
        </div>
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
  fontSize: "inherit",
  padding: 0,
  textDecoration: "underline",
};
