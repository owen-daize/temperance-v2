"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { TemperanceLogo } from "@/components/TemperanceLogo";
import { StrictnessComparison } from "@/components/StrictnessComparison";

interface Device {
  id: number;
  name: string;
  platform: string;
  logging_status: string;
  logging_stopped_at: string | null;
  last_seen: string | null;
  client_version: string | null;
  created_at: string;
}

interface ReportNote {
  id: number;
  item_id: string;
  author_role: string;
  author_email: string;
  note_type: string;
  note_text: string;
  created_at: string;
}

interface DailyReportItem {
  id: number;
  report_date: string;
  status: string;
  strictness_level: string;
  summary: string;
  model_used: string;
  ai_tier: string;
  created_at: string;
  data: {
    overall_status?: string;
    executive_summary?: string;
    clean_highlights?: string[];
    high_confidence_flags?: {
      id: string;
      timestamp: string;
      device: string;
      title: string;
      category: string;
      summary: string;
      evidence: string[];
    }[];
    review_recommended?: {
      id: string;
      timestamp: string;
      device: string;
      title: string;
      summary: string;
      context_notes: string;
      suggested_question: string;
    }[];
    circumvention_notices?: {
      id: string;
      timestamp: string;
      device: string;
      title: string;
      risk_level: "low" | "medium" | "high";
      legitimate_use_note: string;
      bypass_risk: string;
      recommendation: string;
    }[];
    device_integrity_summary?: {
      device: string;
      status: string;
      note: string;
    }[];
    stats?: {
      total_events: number;
      devices_active: number;
      report_date: string;
      chunks_reviewed?: number;
    };
  };
  notes: ReportNote[];
}

interface ContextRule {
  id: number;
  rule_type: "watch_out" | "approved_exception" | "general_context";
  title: string;
  instruction: string;
  created_by_role: string;
  author_email: string;
  created_at: string;
}

interface AppExemption {
  id: number;
  app_identifier: string;
  display_name: string;
  platform: string;
  reason: string;
  created_at: string;
  high_risk?: boolean;
}

interface AuditRecord {
  id: number;
  device_id: number;
  device_name: string;
  platform: string;
  created_at: string;
  resolved_items: Record<string, { resolved: boolean; note?: string; by?: string }>;
  data: {
    overall_readiness?: string;
    summary?: string;
    findings?: {
      id: string;
      title: string;
      severity: "high" | "medium" | "low" | "good";
      category: string;
      detail: string;
      recommendation: string;
    }[];
  };
}

interface Props {
  user: { id: number; email: string; role: string };
  isAdminUser: boolean;
  isPartnerView: boolean;
  partner: { id: number; email: string } | null;
  monitoredUsers: { id: number; email: string }[];
  selectedMonitoredUserId: number | null;
  devices: Device[];
  hasDominion: boolean;
  pendingInvites: {
    sent: { id: number; to_email: string; status: string; direction: string; created_at: string }[];
    received: { id: number; from_email: string; status: string; direction: string; created_at: string }[];
  };
}

const STATUS_BADGE: Record<string, { label: string; bg: string; fg: string; border: string }> = {
  clean: { label: "All Clear", bg: "#ecfdf5", fg: "#166534", border: "#86efac" },
  review_recommended: { label: "Worth Discussing", bg: "#fefce8", fg: "#854d0e", border: "#fde047" },
  integrity_notice: { label: "Integrity Notice", bg: "#eff6ff", fg: "#1e40af", border: "#93c5fd" },
  high_confidence: { label: "High-Confidence Flag", bg: "#fef2f2", fg: "#991b1b", border: "#fca5a5" },
};

const STRICTNESS_META = [
  {
    key: "strict" as const,
    label: "Strict",
    tagline: "Very protective — flags nearly all sexual/adult themes & mature media",
    allows: "Genuine medical or intimate hygiene lookups; instant accidental misclicks.",
    flags: "Nearly all discussion of sexual topics, suggestive media, mature movies/shows, and explicit content.",
  },
  {
    key: "moderate" as const,
    label: "Moderate",
    tagline: "Contextual & balanced — allows legitimate adult news & mild innuendo",
    allows: "Intimate hygiene/medical lookups, crime/news articles involving adult topics, movies with mild innuendo.",
    flags: "Explicit nudity, pornography, erotica, explicit movie scenes, and suggestive spiraling.",
  },
  {
    key: "loose" as const,
    label: "Loose",
    tagline: "Focused strictly on explicit nudity, pornography, and erotica",
    allows: "General mature articles, news, mainstream movies/TV, educational and social browsing.",
    flags: "Explicit pornography, explicit nudity, erotica, and adult creator/cam platforms.",
  },
];

const TIMEZONE_OPTIONS = [
  { value: "America/New_York", label: "Eastern Time (US & Canada)" },
  { value: "America/Chicago", label: "Central Time (US & Canada)" },
  { value: "America/Denver", label: "Mountain Time (US & Canada)" },
  { value: "America/Phoenix", label: "Arizona (No DST)" },
  { value: "America/Los_Angeles", label: "Pacific Time (US & Canada)" },
  { value: "America/Anchorage", label: "Alaska Time" },
  { value: "Pacific/Honolulu", label: "Hawaii Time" },
  { value: "America/Halifax", label: "Atlantic Time (Canada)" },
  { value: "America/St_Johns", label: "Newfoundland Time" },
  { value: "Europe/London", label: "London (GMT/BST)" },
  { value: "Europe/Berlin", label: "Central Europe (Berlin / Paris)" },
  { value: "Europe/Athens", label: "Eastern Europe (Athens)" },
  { value: "Asia/Dubai", label: "Dubai (GST)" },
  { value: "Asia/Kolkata", label: "India (IST)" },
  { value: "Asia/Singapore", label: "Singapore / Hong Kong" },
  { value: "Asia/Tokyo", label: "Tokyo / Seoul" },
  { value: "Australia/Sydney", label: "Sydney (AEST/AEDT)" },
  { value: "Pacific/Auckland", label: "Auckland (NZST/NZDT)" },
  { value: "UTC", label: "UTC" },
];

function formatHourLabel(h: number): string {
  const normalized = ((h % 24) + 24) % 24;
  if (normalized === 0) return "12:00 AM (Midnight)";
  if (normalized === 12) return "12:00 PM (Noon)";
  return normalized < 12 ? `${normalized}:00 AM` : `${normalized - 12}:00 PM`;
}

export default function DashboardClient({
  user,
  isAdminUser,
  isPartnerView,
  partner,
  monitoredUsers,
  selectedMonitoredUserId,
  devices: initialDevices,
  hasDominion,
  pendingInvites,
}: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<"reports" | "policy" | "devices" | "settings">("reports");
  const [devices, setDevices] = useState<Device[]>(initialDevices);

  // Reports state
  const [reports, setReports] = useState<DailyReportItem[]>([]);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [selectedReportId, setSelectedReportId] = useState<number | null>(null);
  const [runningReview, setRunningReview] = useState(false);
  const [reviewMsg, setReviewMsg] = useState("");

  // Per-item note / Teach AI form state
  const [activeNoteKey, setActiveNoteKey] = useState<string | null>(null);
  const [noteMode, setNoteMode] = useState<"user_context" | "partner_discussed" | "partner_approved_exception">("user_context");
  const [noteText, setNoteText] = useState("");
  const [ruleTitleDraft, setRuleTitleDraft] = useState("");
  const [savingNote, setSavingNote] = useState(false);

  // Policy & AI Memory state
  const [policy, setPolicy] = useState<any>(null);
  const [providerCatalog, setProviderCatalog] = useState<
    {
      id: string;
      label: string;
      defaultModel: string;
      baseUrl?: string;
      requiresBaseUrl?: boolean;
      supportsWebGrounding?: boolean;
      models: { id: string; label: string }[];
    }[]
  >([]);
  const [viceCatalog, setViceCatalog] = useState<
    { id: string; label: string; description: string }[]
  >([]);
  const [customModelMode, setCustomModelMode] = useState(false);
  const [byokKeyInput, setByokKeyInput] = useState("");
  const [policySaving, setPolicySaving] = useState(false);
  const [policyMsg, setPolicyMsg] = useState("");
  const [rules, setRules] = useState<ContextRule[]>([]);
  const [newRuleType, setNewRuleType] = useState<"watch_out" | "approved_exception" | "general_context">("watch_out");
  const [newRuleTitle, setNewRuleTitle] = useState("");
  const [newRuleInstr, setNewRuleInstr] = useState("");
  const [addingRule, setAddingRule] = useState(false);

  // Audits state
  const [audits, setAudits] = useState<AuditRecord[]>([]);
  const [deviceActionMsg, setDeviceActionMsg] = useState("");

  // Partner & Notifications state
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteMsg, setInviteMsg] = useState("");
  const [offerEmail, setOfferEmail] = useState("");
  const [offerMsg, setOfferMsg] = useState("");
  const [notifPrefs, setNotifPrefs] = useState<Record<string, boolean>>({});
  const [notifMsg, setNotifMsg] = useState("");
  const [pushSubs, setPushSubs] = useState<any[]>([]);
  const [pushMsg, setPushMsg] = useState("");

  // App / Program Exemptions state
  const [exemptions, setExemptions] = useState<AppExemption[]>([]);
  const [exemptAppInput, setExemptAppInput] = useState("");
  const [exemptPlatform, setExemptPlatform] = useState("all");
  const [exemptReason, setExemptReason] = useState("");
  const [exemptSaving, setExemptSaving] = useState(false);
  const [exemptMsg, setExemptMsg] = useState("");

  // Progressive disclosure & new-user onboarding checklist
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [showAdvancedPolicy, setShowAdvancedPolicy] = useState(false);
  const [personalTermsText, setPersonalTermsText] = useState("");

  // Account & Security state
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwMsg, setPwMsg] = useState("");
  const [delPw, setDelPw] = useState("");
  const [delMsg, setDelMsg] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const viewParam = isPartnerView && selectedMonitoredUserId ? `?viewUser=${selectedMonitoredUserId}` : "";

  const loadReports = useCallback(async () => {
    setReportsLoading(true);
    try {
      const res = await fetch(`/api/v2/reports${viewParam}`);
      if (res.ok) {
        const d = await res.json();
        setReports(d.reports || []);
        if (d.reports?.length > 0) {
          setSelectedReportId((prev) =>
            prev && d.reports.some((r: any) => r.id === prev) ? prev : d.reports[0].id
          );
        }
      }
    } finally {
      setReportsLoading(false);
    }
  }, [viewParam]);

  const loadPolicyAndRules = useCallback(async () => {
    const [pRes, rRes] = await Promise.all([
      fetch(`/api/v2/policy${viewParam}`),
      fetch(`/api/v2/rules${viewParam}`),
    ]);
    if (pRes.ok) {
      const d = await pRes.json();
      setPolicy(d.settings);
      if (d.settings && Array.isArray(d.settings.personal_redaction_terms)) {
        setPersonalTermsText(d.settings.personal_redaction_terms.join(", "));
      }
      const catalog = Array.isArray(d.providers) ? d.providers : [];
      setProviderCatalog(catalog);
      setViceCatalog(Array.isArray(d.vice_categories) ? d.vice_categories : []);
      if (d.settings) {
        const entry = catalog.find((p: any) => p.id === d.settings.byok_provider);
        const savedModel = d.settings.byok_model || "";
        const isListed =
          !savedModel ||
          Boolean(entry?.models?.some((m: any) => m.id === savedModel));
        setCustomModelMode(Boolean(entry?.requiresBaseUrl) || !isListed);
      }
    }
    if (rRes.ok) {
      const d = await rRes.json();
      setRules(d.rules || []);
    }
  }, [viewParam]);

  const loadAudits = useCallback(async () => {
    const [aRes, eRes] = await Promise.all([
      fetch(`/api/v2/audit${viewParam}`),
      fetch(`/api/v2/exemptions${viewParam}`),
    ]);
    if (aRes.ok) {
      const d = await aRes.json();
      setAudits(d.audits || []);
    }
    if (eRes.ok) {
      const d = await eRes.json();
      setExemptions(d.exemptions || []);
    }
  }, [viewParam]);

  async function handleAddExemption(e: React.FormEvent) {
    e.preventDefault();
    if (!exemptAppInput.trim()) return;
    setExemptSaving(true);
    setExemptMsg("");
    try {
      const res = await fetch("/api/v2/exemptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          app_identifier: exemptAppInput.trim(),
          display_name: exemptAppInput.trim(),
          platform: exemptPlatform,
          reason: exemptReason.trim(),
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setExemptMsg(`Error: ${d.error || "Could not add exemption"}`);
      } else {
        setExemptAppInput("");
        setExemptReason("");
        setExemptMsg("App exempted — your accountability partner has been notified immediately.");
        await loadAudits();
      }
    } finally {
      setExemptSaving(false);
    }
  }

  async function handleRemoveExemption(id: number, name: string) {
    setExemptMsg("");
    const res = await fetch(`/api/v2/exemptions?id=${id}`, { method: "DELETE" });
    if (res.ok) {
      setExemptMsg(`Removed exemption for "${name}" — your partner has been notified.`);
      await loadAudits();
    }
  }

  const loadNotifications = useCallback(async () => {
    const [nRes, pRes] = await Promise.all([
      fetch("/api/notifications"),
      fetch("/api/push/subscribe"),
    ]);
    if (nRes.ok) {
      const d = await nRes.json();
      setNotifPrefs(d.preferences || {});
    }
    if (pRes.ok) {
      const d = await pRes.json();
      setPushSubs(d.subscriptions || []);
    }
  }, []);

  useEffect(() => {
    loadReports();
    loadPolicyAndRules();
    loadAudits();
    loadNotifications();
  }, [loadReports, loadPolicyAndRules, loadAudits, loadNotifications]);

  const selectedReport = reports.find((r) => r.id === selectedReportId) || reports[0] || null;

  async function handleRunReviewNow() {
    setRunningReview(true);
    setReviewMsg("");
    try {
      const res = await fetch("/api/v2/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notify: true }),
      });
      const d = await res.json();
      if (!res.ok) {
        setReviewMsg(`Error: ${d.error || "Review failed"}`);
      } else {
        setReviewMsg(`Daily report generated (${d.model_used}).`);
        await loadReports();
      }
    } catch (e: any) {
      setReviewMsg(`Error: ${e.message}`);
    } finally {
      setRunningReview(false);
    }
  }

  async function handleSaveNote(reportId: number, itemId: string) {
    if (!noteText.trim()) return;
    setSavingNote(true);
    try {
      const res = await fetch(`/api/v2/reports/${reportId}/note`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item_id: itemId,
          note_type: noteMode,
          note_text: noteText.trim(),
          rule_title: ruleTitleDraft.trim() || undefined,
        }),
      });
      if (res.ok) {
        setActiveNoteKey(null);
        setNoteText("");
        setRuleTitleDraft("");
        await Promise.all([loadReports(), loadPolicyAndRules()]);
      }
    } finally {
      setSavingNote(false);
    }
  }

  async function handleSavePolicy() {
    if (!policy) return;
    setPolicySaving(true);
    setPolicyMsg("");
    try {
      const payload: any = {
        strictness_level: policy.strictness_level,
        enabled_categories: policy.enabled_categories || ["adult"],
        ai_tier: policy.ai_tier,
        byok_provider: policy.byok_provider,
        byok_model: policy.byok_model,
        byok_base_url: policy.byok_base_url || "",
        managed_fallback_enabled: policy.managed_fallback_enabled,
        enable_web_grounding: policy.enable_web_grounding,
        pii_scrubbing_enabled: policy.pii_scrubbing_enabled !== false,
        personal_redaction_terms: personalTermsText
          .split(/[,\n]+/)
          .map((t) => t.trim())
          .filter((t) => t.length >= 3)
          .slice(0, 15),
        report_hour: Number(policy.report_hour),
        timezone: policy.timezone,
      };
      if (byokKeyInput.trim()) {
        payload.byok_api_key = byokKeyInput.trim();
      }
      const res = await fetch("/api/v2/policy", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (!res.ok) {
        setPolicyMsg(`Error: ${d.error}`);
      } else {
        setByokKeyInput("");
        setPolicyMsg("Saved policy and AI configuration.");
        await loadPolicyAndRules();
      }
    } finally {
      setPolicySaving(false);
    }
  }

  async function handleAddRule(e: React.FormEvent) {
    e.preventDefault();
    if (!newRuleTitle.trim() || !newRuleInstr.trim()) return;
    setAddingRule(true);
    try {
      const res = await fetch("/api/v2/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target_user_id: isPartnerView ? selectedMonitoredUserId : undefined,
          rule_type: newRuleType,
          title: newRuleTitle.trim(),
          instruction: newRuleInstr.trim(),
        }),
      });
      if (res.ok) {
        setNewRuleTitle("");
        setNewRuleInstr("");
        await loadPolicyAndRules();
      }
    } finally {
      setAddingRule(false);
    }
  }

  async function handleDeleteRule(id: number) {
    const res = await fetch(`/api/v2/rules?id=${id}`, { method: "DELETE" });
    if (res.ok) await loadPolicyAndRules();
  }

  async function handleToggleLogging(device: Device) {
    const stopping = device.logging_status === "active";
    let reason = "";
    if (stopping) {
      const ok = window.confirm(
        `End logging on "${device.name}"?\n\nThis will IMMEDIATELY alert your accountability partner via Push and/or Email and record the stop in today's daily report.`
      );
      if (!ok) return;
      reason = window.prompt("Optional note for your partner (why you are stopping logging):") || "";
    }
    setDeviceActionMsg("");
    const res = await fetch("/api/v2/logging-state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        device_id: device.id,
        action: stopping ? "stop_by_user" : "resume",
        reason,
      }),
    });
    if (res.ok) {
      setDevices((prev) =>
        prev.map((d) =>
          d.id === device.id
            ? {
                ...d,
                logging_status: stopping ? "stopped_by_user" : "active",
                logging_stopped_at: stopping ? new Date().toISOString() : null,
              }
            : d
        )
      );
      setDeviceActionMsg(
        stopping
          ? `Logging stopped on ${device.name}. Your partner has been notified immediately.`
          : `Logging resumed on ${device.name}.`
      );
    }
  }

  async function handleToggleAuditItem(auditId: number, findingId: string, currentlyResolved: boolean) {
    const res = await fetch("/api/v2/audit", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audit_id: auditId,
        finding_id: findingId,
        resolved: !currentlyResolved,
      }),
    });
    if (res.ok) await loadAudits();
  }

  async function handleSwitchRole() {
    const targetRole = isPartnerView ? "user" : "partner";
    const res = await fetch("/api/auth/switch-role", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: targetRole }),
    });
    if (res.ok) router.refresh();
  }

  async function handleInvitePartner(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviteMsg("");
    const res = await fetch("/api/partner/invite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: inviteEmail.trim() }),
    });
    const d = await res.json();
    setInviteMsg(res.ok ? `Invite sent to ${inviteEmail.trim()}.` : d.error || "Failed to send invite.");
    if (res.ok) {
      setInviteEmail("");
      router.refresh();
    }
  }

  async function handleOfferToPartner(e: React.FormEvent) {
    e.preventDefault();
    if (!offerEmail.trim()) return;
    setOfferMsg("");
    const res = await fetch("/api/partner/offer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: offerEmail.trim() }),
    });
    const d = await res.json();
    setOfferMsg(
      res.ok
        ? `Offer sent to ${offerEmail.trim()}! Once they accept, you can review their daily reports from Partner View.`
        : d.error || "Failed to send offer."
    );
    if (res.ok) {
      setOfferEmail("");
      router.refresh();
    }
  }

  async function handleRespondInvite(inviteId: number, accept: boolean) {
    const endpoint = accept ? "/api/partner/accept" : "/api/partner/decline";
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inviteId }),
    });
    if (res.ok) router.refresh();
  }

  async function handleSaveNotifPrefs(updated: Record<string, boolean>) {
    setNotifPrefs(updated);
    setNotifMsg("");
    const res = await fetch("/api/notifications", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preferences: updated }),
    });
    setNotifMsg(res.ok ? "Notification preferences saved." : "Failed to save preferences.");
  }

  async function handleEnablePush() {
    setPushMsg("");
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        setPushMsg("Web Push is not supported in this browser.");
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setPushMsg("Browser notification permission was denied.");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const keyRes = await fetch("/api/push/vapid-key");
      const { publicKey } = await keyRes.json();
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
      const subJson = sub.toJSON();
      const saveRes = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: subJson.endpoint,
          keys: subJson.keys,
          device_name: navigator.userAgent.includes("Mobile") ? "Mobile Browser" : "Desktop Browser",
        }),
      });
      if (saveRes.ok) {
        setPushMsg("Push notifications enabled on this browser.");
        await handleSaveNotifPrefs({ ...notifPrefs, notify_via_push: true });
        await loadNotifications();
      } else {
        setPushMsg("Failed to register push subscription.");
      }
    } catch (e: any) {
      setPushMsg(`Push setup failed: ${e.message}`);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg("");
    const res = await fetch("/api/auth/change-password", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: curPw, newPassword: newPw }),
    });
    const d = await res.json();
    if (res.ok) {
      setCurPw("");
      setNewPw("");
      setPwMsg("Password updated successfully.");
    } else {
      setPwMsg(`Error: ${d.error || "Could not change password"}`);
    }
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setDelMsg("");
    const res = await fetch("/api/auth/delete-account", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: delPw }),
    });
    const d = await res.json();
    if (res.ok) {
      router.push("/");
    } else {
      setDelMsg(`Error: ${d.error || "Could not delete account"}`);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)" }}>
      {/* ── Top Header ───────────────────────────────────────── */}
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
            maxWidth: 1120,
            margin: "0 auto",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div
            onClick={() => router.push("/")}
            title="View Temperance Home Page"
            style={{ display: "flex", alignItems: "center", gap: 12, cursor: "pointer" }}
          >
            <TemperanceLogo size={32} />
            <div>
              <div style={{ fontSize: "1.2em", letterSpacing: "0.06em", fontWeight: 600 }}>
                Temperance{" "}
                <span
                  style={{
                    fontSize: "0.62em",
                    padding: "2px 8px",
                    borderRadius: 12,
                    background: "rgba(201,168,76,0.18)",
                    color: "var(--gold)",
                    verticalAlign: "middle",
                  }}
                >
                  {isPartnerView ? "Partner View" : "Personal View"}
                </span>
              </div>
              <div style={{ fontSize: "0.82em", color: "rgba(255,255,255,0.6)" }}>
                {user.email}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            {isPartnerView && monitoredUsers.length > 1 && (
              <select
                value={selectedMonitoredUserId ?? ""}
                onChange={(e) => router.push(`/dashboard?viewUser=${e.target.value}`)}
                style={headerSelect}
              >
                {monitoredUsers.map((m) => (
                  <option key={m.id} value={m.id} style={{ color: "#111" }}>
                    Monitoring: {m.email}
                  </option>
                ))}
              </select>
            )}
            {(isPartnerView || monitoredUsers.length > 0) && (
              <button onClick={handleSwitchRole} style={headerBtn}>
                Switch to {isPartnerView ? "Personal View" : "Partner View"}
              </button>
            )}
            <button onClick={() => router.push("/")} style={headerBtn}>
              Home
            </button>
            <button onClick={() => router.push("/download")} style={headerBtn}>
              Download Logger
            </button>
            {hasDominion && (
              <button onClick={() => router.push("/dominion")} style={headerBtn}>
                Dominion
              </button>
            )}
            {isAdminUser && (
              <button onClick={() => router.push("/admin")} style={headerBtn}>
                Admin
              </button>
            )}
            <button onClick={handleLogout} style={headerBtn}>
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* ── Navigation Tabs ──────────────────────────────────── */}
      <nav
        style={{
          background: "var(--bg-card)",
          borderBottom: "1px solid var(--border)",
          padding: "0 24px",
        }}
      >
        <div style={{ maxWidth: 1120, margin: "0 auto", display: "flex", gap: 6, overflowX: "auto" }}>
          {(
            [
              ["reports", "Daily Reports"],
              ["policy", "AI Policy & Memory"],
              ["devices", "Devices & Audits"],
              ["settings", "Partner & Notifications"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              style={{
                padding: "14px 18px",
                background: "transparent",
                border: "none",
                borderBottom: tab === key ? "2px solid var(--gold)" : "2px solid transparent",
                color: tab === key ? "var(--text)" : "var(--text-muted)",
                fontFamily: "inherit",
                fontSize: "1em",
                fontWeight: tab === key ? 600 : 400,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </nav>

      {/* ── Main Content ─────────────────────────────────────── */}
      <main style={{ maxWidth: 1120, margin: "0 auto", padding: "28px 24px 64px" }}>
        {/* New-User Quick-Start Setup Checklist */}
        {!isPartnerView && !onboardingDismissed && (!partner?.email || devices.length === 0) && (() => {
          const steps = [
            {
              done: true,
              title: "1. Account & Managed Gemini AI Ready",
              desc: "Gemini daily review is active by default — zero API key setup needed.",
              actionLabel: null as string | null,
              onAction: () => {},
            },
            {
              done: Boolean(partner?.email),
              title: "2. Connect an Accountability Partner",
              desc: partner?.email
                ? `Connected with ${partner.email}.`
                : "Invite someone you trust so daily reports and alerts are shared transparently.",
              actionLabel: partner?.email ? null : "Invite Partner",
              onAction: () => setTab("settings"),
            },
            {
              done: devices.length > 0,
              title: "3. Install & Link Your First Device",
              desc:
                devices.length > 0
                  ? `${devices.length} device(s) linked.`
                  : "Download the lightweight Linux, Windows, or Android logger and sign in once.",
              actionLabel: devices.length > 0 ? null : "Download Logger",
              onAction: () => router.push("/download"),
            },
            {
              done: Boolean(policy),
              title: "4. Choose Strictness & Report Time",
              desc: `Currently set to ${policy?.strictness_level || "moderate"} at ${formatHourLabel(
                Number(policy?.report_hour ?? 22)
              )}. Customize anytime.`,
              actionLabel: "Review Settings",
              onAction: () => setTab("policy"),
            },
          ];
          const doneCount = steps.filter((s) => s.done).length;
          return (
            <div
              style={{
                ...cardStyle,
                marginBottom: 22,
                borderColor: "var(--gold)",
                background: "var(--bg-card)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 12,
                  marginBottom: 14,
                }}
              >
                <div>
                  <div style={{ fontSize: "0.78em", letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--gold)", fontWeight: 600 }}>
                    Quick-Start Setup ({doneCount} of 4 Ready)
                  </div>
                  <h2 style={{ margin: "4px 0 2px", fontWeight: 400, fontSize: "1.35em" }}>
                    Welcome to Temperance — Finish Setting Up in Minutes
                  </h2>
                </div>
                <button
                  onClick={() => setOnboardingDismissed(true)}
                  style={{ ...subtleBtnStyle, fontSize: "0.82em", padding: "4px 10px" }}
                >
                  Dismiss
                </button>
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                  gap: 12,
                }}
              >
                {steps.map((s) => (
                  <div
                    key={s.title}
                    style={{
                      padding: 14,
                      borderRadius: 10,
                      border: s.done ? "1px solid rgba(22,163,74,0.35)" : "1px solid var(--border)",
                      background: s.done ? "rgba(22,163,74,0.05)" : "var(--bg)",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      gap: 10,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: "0.95em", color: s.done ? "#15803d" : "var(--text)" }}>
                        {s.done ? "✓ " : ""}{s.title}
                      </div>
                      <div style={{ fontSize: "0.85em", color: "var(--text-muted)", marginTop: 4, lineHeight: 1.45 }}>
                        {s.desc}
                      </div>
                    </div>
                    {s.actionLabel && (
                      <button
                        onClick={s.onAction}
                        style={{ ...primaryBtnStyle, padding: "6px 12px", fontSize: "0.86em", alignSelf: "flex-start" }}
                      >
                        {s.actionLabel}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {isPartnerView && monitoredUsers.length === 0 && (
          <div style={cardStyle}>
            <h2 style={{ marginTop: 0 }}>No Linked Accountability Users Yet</h2>
            <p style={{ color: "var(--text-muted)" }}>
              Once someone invites you as their accountability partner (check{" "}
              <strong>Partner &amp; Notifications</strong> for pending invites), their daily
              reports and device readiness audits will appear here.
            </p>
          </div>
        )}

        {/* ═══════════════ TAB 1: DAILY REPORTS ═══════════════ */}
        {tab === "reports" && (!isPartnerView || monitoredUsers.length > 0) && (
          <div>
            {/* Summary Strip */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 12,
                marginBottom: 20,
              }}
            >
              <div>
                <h1 style={{ margin: 0, fontSize: "1.8em", fontWeight: 400 }}>
                  Daily Accountability Reports
                </h1>
                <p style={{ margin: "4px 0 0", color: "var(--text-muted)", fontSize: "0.95em" }}>
                  One high-reasoning daily review across all devices &middot; Active tier:{" "}
                  <strong style={{ textTransform: "capitalize" }}>
                    {policy?.strictness_level || "moderate"}
                  </strong>
                </p>
              </div>
              {!isPartnerView && (
                <button
                  onClick={handleRunReviewNow}
                  disabled={runningReview}
                  style={primaryBtnStyle}
                >
                  {runningReview ? "Reviewing Today's Logs…" : "Run Today's Review Now"}
                </button>
              )}
            </div>

            {reviewMsg && (
              <div
                style={{
                  ...cardStyle,
                  padding: "12px 16px",
                  marginBottom: 16,
                  borderLeft: "4px solid var(--gold)",
                }}
              >
                {reviewMsg}
              </div>
            )}

            {reportsLoading ? (
              <div style={cardStyle}>Loading daily reports…</div>
            ) : reports.length === 0 ? (
              <div style={cardStyle}>
                <h3 style={{ marginTop: 0 }}>No Daily Reports Yet</h3>
                <p style={{ color: "var(--text-muted)", lineHeight: 1.6 }}>
                  Once your desktop or Android logger syncs activity, Temperance compiles the
                  day&apos;s timeline and runs a single daily AI review — sending the summary to both
                  you and your accountability partner.
                </p>
              </div>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "minmax(220px, 260px) 1fr",
                  gap: 20,
                  alignItems: "start",
                }}
              >
                {/* Date Rail */}
                <div style={{ ...cardStyle, padding: 12 }}>
                  <div
                    style={{
                      fontSize: "0.8em",
                      textTransform: "uppercase",
                      letterSpacing: "0.08em",
                      color: "var(--text-muted)",
                      padding: "4px 8px 10px",
                    }}
                  >
                    Recent Days
                  </div>
                  {reports.map((r) => {
                    const badge = STATUS_BADGE[r.status] || STATUS_BADGE.review_recommended;
                    const active = selectedReport?.id === r.id;
                    return (
                      <button
                        key={r.id}
                        onClick={() => setSelectedReportId(r.id)}
                        style={{
                          width: "100%",
                          textAlign: "left",
                          padding: "10px 12px",
                          marginBottom: 6,
                          borderRadius: 8,
                          border: active ? "1px solid var(--gold)" : "1px solid var(--border-light)",
                          background: active ? "rgba(201,168,76,0.09)" : "transparent",
                          color: "var(--text)",
                          fontFamily: "inherit",
                          cursor: "pointer",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <strong>{r.report_date}</strong>
                          <span
                            style={{
                              fontSize: "0.72em",
                              padding: "2px 7px",
                              borderRadius: 10,
                              background: badge.bg,
                              color: badge.fg,
                              border: `1px solid ${badge.border}`,
                            }}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <div style={{ fontSize: "0.82em", color: "var(--text-muted)", marginTop: 4 }}>
                          Tier: {r.strictness_level}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Report Detail */}
                {selectedReport && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    {/* Executive Summary */}
                    <div style={cardStyle}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: 8,
                        }}
                      >
                        <h2 style={{ margin: 0, fontWeight: 400 }}>
                          Report for {selectedReport.report_date}
                        </h2>
                        {(() => {
                          const b =
                            STATUS_BADGE[selectedReport.status] || STATUS_BADGE.review_recommended;
                          return (
                            <span
                              style={{
                                padding: "4px 12px",
                                borderRadius: 16,
                                fontSize: "0.85em",
                                background: b.bg,
                                color: b.fg,
                                border: `1px solid ${b.border}`,
                                fontWeight: 600,
                              }}
                            >
                              {b.label}
                            </span>
                          );
                        })()}
                      </div>
                      <p style={{ lineHeight: 1.65, fontSize: "1.06em", margin: "12px 0" }}>
                        {selectedReport.data.executive_summary || selectedReport.summary}
                      </p>

                      {selectedReport.data.clean_highlights &&
                        selectedReport.data.clean_highlights.length > 0 && (
                          <ul style={{ margin: "8px 0 12px", paddingLeft: 20, color: "var(--text-muted)" }}>
                            {selectedReport.data.clean_highlights.map((h, i) => (
                              <li key={i}>{h}</li>
                            ))}
                          </ul>
                        )}

                      {/* Device Integrity Pills */}
                      {selectedReport.data.device_integrity_summary &&
                        selectedReport.data.device_integrity_summary.length > 0 && (
                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                            {selectedReport.data.device_integrity_summary.map((d, i) => (
                              <span
                                key={i}
                                style={{
                                  fontSize: "0.82em",
                                  padding: "4px 10px",
                                  borderRadius: 6,
                                  background:
                                    d.status === "healthy" ? "rgba(22,101,52,0.1)" : "rgba(185,28,28,0.1)",
                                  color: d.status === "healthy" ? "#166534" : "#b91c1c",
                                }}
                              >
                                {d.device}: {d.status.replace(/_/g, " ")} {d.note ? `— ${d.note}` : ""}
                              </span>
                            ))}
                          </div>
                        )}

                      <div style={{ fontSize: "0.8em", color: "var(--text-light)", marginTop: 12 }}>
                        Model: {selectedReport.model_used || "n/a"} &middot; Mode: {selectedReport.ai_tier} &middot;{" "}
                        {selectedReport.data.stats?.total_events ?? 0} events reviewed
                        {(selectedReport.data.stats?.chunks_reviewed ?? 1) > 1 &&
                          ` (${selectedReport.data.stats!.chunks_reviewed} parts)`}
                      </div>
                    </div>

                    {/* Section 1: High-Confidence Flags */}
                    {(selectedReport.data.high_confidence_flags?.length ?? 0) > 0 && (
                      <div style={{ ...cardStyle, borderLeft: "4px solid #b91c1c" }}>
                        <h3 style={{ marginTop: 0, color: "#b91c1c" }}>
                          High-Confidence Content Flags ({selectedReport.data.high_confidence_flags!.length})
                        </h3>
                        {selectedReport.data.high_confidence_flags!.map((item) => (
                          <ReportFindingCard
                            key={item.id}
                            reportId={selectedReport.id}
                            itemId={item.id}
                            title={item.title}
                            meta={`${item.timestamp} · ${item.device} · ${item.category}`}
                            body={item.summary}
                            extra={
                              item.evidence?.length
                                ? `Evidence: ${item.evidence.join(" · ")}`
                                : undefined
                            }
                            notes={selectedReport.notes.filter((n) => n.item_id === item.id)}
                            isPartnerView={isPartnerView}
                            activeNoteKey={activeNoteKey}
                            noteMode={noteMode}
                            noteText={noteText}
                            ruleTitleDraft={ruleTitleDraft}
                            savingNote={savingNote}
                            onOpenNote={(mode) => {
                              setActiveNoteKey(`${selectedReport.id}:${item.id}`);
                              setNoteMode(mode);
                              setRuleTitleDraft(item.title);
                              setNoteText("");
                            }}
                            onCancelNote={() => setActiveNoteKey(null)}
                            onNoteTextChange={setNoteText}
                            onRuleTitleChange={setRuleTitleDraft}
                            onSubmitNote={() => handleSaveNote(selectedReport.id, item.id)}
                          />
                        ))}
                      </div>
                    )}

                    {/* Section 2: Worth Discussing */}
                    {(selectedReport.data.review_recommended?.length ?? 0) > 0 && (
                      <div style={{ ...cardStyle, borderLeft: "4px solid #ca8a04" }}>
                        <h3 style={{ marginTop: 0, color: "#a16207" }}>
                          Worth Discussing ({selectedReport.data.review_recommended!.length})
                        </h3>
                        <p style={{ marginTop: -8, fontSize: "0.9em", color: "var(--text-muted)" }}>
                          Items that may have been problematic — decide together whether this needs attention, or teach the AI if it was a vetted exception.
                        </p>
                        {selectedReport.data.review_recommended!.map((item) => (
                          <ReportFindingCard
                            key={item.id}
                            reportId={selectedReport.id}
                            itemId={item.id}
                            title={item.title}
                            meta={`${item.timestamp} · ${item.device}`}
                            body={item.summary}
                            extra={[
                              item.context_notes ? `Context: ${item.context_notes}` : "",
                              item.suggested_question
                                ? `Conversation starter: "${item.suggested_question}"`
                                : "",
                            ]
                              .filter(Boolean)
                              .join("\n")}
                            notes={selectedReport.notes.filter((n) => n.item_id === item.id)}
                            isPartnerView={isPartnerView}
                            activeNoteKey={activeNoteKey}
                            noteMode={noteMode}
                            noteText={noteText}
                            ruleTitleDraft={ruleTitleDraft}
                            savingNote={savingNote}
                            onOpenNote={(mode) => {
                              setActiveNoteKey(`${selectedReport.id}:${item.id}`);
                              setNoteMode(mode);
                              setRuleTitleDraft(item.title);
                              setNoteText("");
                            }}
                            onCancelNote={() => setActiveNoteKey(null)}
                            onNoteTextChange={setNoteText}
                            onRuleTitleChange={setRuleTitleDraft}
                            onSubmitNote={() => handleSaveNote(selectedReport.id, item.id)}
                          />
                        ))}
                      </div>
                    )}

                    {/* Section 3: Integrity & Potential Circumvention */}
                    {(selectedReport.data.circumvention_notices?.length ?? 0) > 0 && (
                      <div style={{ ...cardStyle, borderLeft: "4px solid #1d4ed8" }}>
                        <h3 style={{ marginTop: 0, color: "#1d4ed8" }}>
                          Integrity &amp; Potential Circumvention ({selectedReport.data.circumvention_notices!.length})
                        </h3>
                        <p style={{ marginTop: -8, fontSize: "0.9em", color: "var(--text-muted)" }}>
                          Tools or changes that may have a legitimate use case but could also circumvent daily logging. If verified legitimate, the partner can click <strong>Teach AI</strong> so it isn&apos;t repeatedly flagged.
                        </p>
                        {selectedReport.data.circumvention_notices!.map((item) => (
                          <ReportFindingCard
                            key={item.id}
                            reportId={selectedReport.id}
                            itemId={item.id}
                            title={`${item.title} (${item.risk_level.toUpperCase()} risk)`}
                            meta={`${item.timestamp} · ${item.device}`}
                            body={`Bypass risk: ${item.bypass_risk}`}
                            extra={[
                              item.legitimate_use_note
                                ? `Possible legitimate use: ${item.legitimate_use_note}`
                                : "",
                              item.recommendation ? `Recommendation: ${item.recommendation}` : "",
                            ]
                              .filter(Boolean)
                              .join("\n")}
                            notes={selectedReport.notes.filter((n) => n.item_id === item.id)}
                            isPartnerView={isPartnerView}
                            activeNoteKey={activeNoteKey}
                            noteMode={noteMode}
                            noteText={noteText}
                            ruleTitleDraft={ruleTitleDraft}
                            savingNote={savingNote}
                            onOpenNote={(mode) => {
                              setActiveNoteKey(`${selectedReport.id}:${item.id}`);
                              setNoteMode(mode);
                              setRuleTitleDraft(item.title);
                              setNoteText("");
                            }}
                            onCancelNote={() => setActiveNoteKey(null)}
                            onNoteTextChange={setNoteText}
                            onRuleTitleChange={setRuleTitleDraft}
                            onSubmitNote={() => handleSaveNote(selectedReport.id, item.id)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ═══════════════ TAB 2: AI POLICY & MEMORY ═══════════════ */}
        {tab === "policy" && policy && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {/* Strictness Level */}
            <div style={cardStyle}>
              <h2 style={{ marginTop: 0, fontWeight: 400 }}>Review Strictness Level</h2>
              <p style={{ color: "var(--text-muted)", marginTop: -6 }}>
                Controls how sensitive the daily high-reasoning review is. Even at Strict, the AI
                distinguishes genuine medical/hygiene lookups from sexual content. Lowering
                strictness immediately notifies your partner.
              </p>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                  gap: 14,
                  marginTop: 16,
                }}
              >
                {STRICTNESS_META.map((m) => {
                  const selected = policy.strictness_level === m.key;
                  return (
                    <div
                      key={m.key}
                      onClick={() =>
                        !isPartnerView && setPolicy({ ...policy, strictness_level: m.key })
                      }
                      style={{
                        padding: 16,
                        borderRadius: 10,
                        border: selected ? "2px solid var(--gold)" : "1px solid var(--border)",
                        background: selected ? "rgba(201,168,76,0.08)" : "transparent",
                        cursor: isPartnerView ? "default" : "pointer",
                      }}
                    >
                      <div style={{ fontWeight: 600, fontSize: "1.1em" }}>{m.label}</div>
                      <div style={{ fontSize: "0.88em", color: "var(--text-muted)", margin: "4px 0 10px" }}>
                        {m.tagline}
                      </div>
                      <div style={{ fontSize: "0.85em", lineHeight: 1.45 }}>
                        <strong>Allows:</strong> {m.allows}
                      </div>
                      <div style={{ fontSize: "0.85em", lineHeight: 1.45, marginTop: 6 }}>
                        <strong>Flags:</strong> {m.flags}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Click-to-open interactive sample daily log comparison */}
              <StrictnessComparison activeTier={policy.strictness_level} />
            </div>

            {/* Essential Schedule & Default AI Engine */}
            {!isPartnerView && (
              <div style={cardStyle}>
                <h2 style={{ marginTop: 0, fontWeight: 400 }}>Daily Report Schedule &amp; AI Engine</h2>
                <p style={{ color: "var(--text-muted)", marginTop: -6 }}>
                  Temperance uses <strong>Managed Gemini AI</strong> by default with zero API setup.
                  Pick when you&apos;d like your daily report delivered, or expand{" "}
                  <strong>Advanced Customization</strong> below if you want extra categories, custom prompts,
                  or your own API key.
                </p>

                <div
                  style={{
                    padding: "12px 14px",
                    borderRadius: 10,
                    border: "1px solid var(--border)",
                    background: "var(--bg)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 10,
                    marginBottom: 16,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>
                      Active Engine:{" "}
                      <span style={{ color: "var(--gold)" }}>
                        {policy.ai_tier === "managed"
                          ? "Managed Gemini AI (Default — Ready Out of the Box)"
                          : `Custom BYOK (${policy.byok_provider})`}
                      </span>
                    </div>
                    <div style={{ fontSize: "0.86em", color: "var(--text-muted)", marginTop: 2 }}>
                      {policy.ai_tier === "managed"
                        ? "Automatic high-reasoning daily review + web search grounding enabled."
                        : "Using your own encrypted API key. You can switch back to Managed Gemini anytime below."}
                    </div>
                  </div>
                  {policy.ai_tier === "byok" && (
                    <button
                      type="button"
                      onClick={() => setPolicy({ ...policy, ai_tier: "managed" })}
                      style={subtleBtnStyle}
                    >
                      Switch Back to Default Gemini
                    </button>
                  )}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14, marginBottom: 16 }}>
                  <div>
                    <label style={labelStyle}>Daily Report Delivery Time</label>
                    <select
                      value={Number(policy.report_hour ?? 22)}
                      onChange={(e) => setPolicy({ ...policy, report_hour: Number(e.target.value) })}
                      style={inputStyle}
                    >
                      {Array.from({ length: 24 }, (_, h) => (
                        <option key={h} value={h}>
                          {formatHourLabel(h)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>Timezone</label>
                    <select
                      value={policy.timezone || "America/New_York"}
                      onChange={(e) => setPolicy({ ...policy, timezone: e.target.value })}
                      style={inputStyle}
                    >
                      {!TIMEZONE_OPTIONS.some((tz) => tz.value === policy.timezone) && policy.timezone && (
                        <option value={policy.timezone}>{policy.timezone}</option>
                      )}
                      {TIMEZONE_OPTIONS.map((tz) => (
                        <option key={tz.value} value={tz.value}>
                          {tz.label} ({tz.value})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <button onClick={handleSavePolicy} disabled={policySaving} style={primaryBtnStyle}>
                    {policySaving ? "Saving…" : "Save Settings"}
                  </button>
                  {policyMsg && <span style={{ fontSize: "0.92em", color: "var(--text-muted)" }}>{policyMsg}</span>}
                </div>
              </div>
            )}

            {/* Collapsible Advanced Customization Drawer */}
            <div style={{ border: "1px solid var(--border)", borderRadius: 12, background: "var(--bg-card)", overflow: "hidden" }}>
              <button
                type="button"
                onClick={() => setShowAdvancedPolicy((v) => !v)}
                style={{
                  width: "100%",
                  padding: "16px 20px",
                  background: "transparent",
                  border: "none",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  cursor: "pointer",
                  textAlign: "left",
                  color: "var(--text)",
                  fontFamily: "inherit",
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: "1.08em" }}>
                    Advanced Customization{" "}
                    <span style={{ fontSize: "0.78em", fontWeight: 400, color: "var(--text-muted)" }}>
                      (Optional)
                    </span>
                  </div>
                  <div style={{ fontSize: "0.88em", color: "var(--text-muted)", marginTop: 2 }}>
                    Additional vice categories ({(policy.enabled_categories || ["adult"]).length} active) &middot;{" "}
                    Custom Watch-Outs &amp; Partner Memory ({rules.length}) &middot; Bring Your Own API Key (BYOK)
                  </div>
                </div>
                <span style={{ color: "var(--gold)", fontSize: "1.1em" }}>
                  {showAdvancedPolicy || isPartnerView ? "▲" : "▼"}
                </span>
              </button>

              {(showAdvancedPolicy || isPartnerView) && (
                <div style={{ padding: "4px 20px 22px", borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 20 }}>
                  {/* Accountability Focus Areas (Vices) */}
                  <div style={{ paddingTop: 14 }}>
                    <h3 style={{ marginTop: 0, fontWeight: 500 }}>Accountability Categories (Vices)</h3>
                    <p style={{ color: "var(--text-muted)", marginTop: -6, fontSize: "0.92em" }}>
                      Adult content is enabled by default. Optionally enable monitoring for gambling,
                      substances, compulsive shopping, doomscrolling, and more. Turning off a previously
                      enabled category immediately notifies your partner.
                    </p>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                        gap: 12,
                        marginTop: 12,
                      }}
                    >
                      {viceCatalog.map((v) => {
                        const activeList: string[] = Array.isArray(policy.enabled_categories)
                          ? policy.enabled_categories
                          : ["adult"];
                        const checked = activeList.includes(v.id);
                        return (
                          <label
                            key={v.id}
                            style={{
                              display: "flex",
                              gap: 10,
                              alignItems: "flex-start",
                              padding: "12px 14px",
                              borderRadius: 10,
                              border: checked ? "1.5px solid var(--gold)" : "1px solid var(--border)",
                              background: checked ? "rgba(201,168,76,0.07)" : "transparent",
                              cursor: isPartnerView ? "default" : "pointer",
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={isPartnerView}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? Array.from(new Set([...activeList, v.id]))
                                  : activeList.filter((id) => id !== v.id);
                                if (next.length > 0) {
                                  setPolicy({ ...policy, enabled_categories: next });
                                }
                              }}
                              style={{ marginTop: 4 }}
                            />
                            <div>
                              <div style={{ fontWeight: 600 }}>{v.label}</div>
                              <div style={{ fontSize: "0.85em", color: "var(--text-muted)", marginTop: 2, lineHeight: 1.4 }}>
                                {v.description}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Secondary BYOK & Grounding Engine Options */}
                  {!isPartnerView && (
                    <div style={{ borderTop: "1px solid var(--border)", paddingTop: 18 }}>
                      <h3 style={{ marginTop: 0, fontWeight: 500 }}>AI Engine &amp; Bring Your Own Key (BYOK)</h3>
                      <p style={{ color: "var(--text-muted)", marginTop: -6, fontSize: "0.92em" }}>
                        <strong>Managed Gemini</strong> is the recommended default. If you prefer to use
                        your own API key (encrypted at rest) or choose another model provider, switch to BYOK below.
                      </p>

                      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
                        <label style={radioCard(policy.ai_tier === "managed")}>
                          <input
                            type="radio"
                            checked={policy.ai_tier === "managed"}
                            onChange={() => setPolicy({ ...policy, ai_tier: "managed" })}
                          />{" "}
                          <strong>Managed — Temperance Gemini (Recommended Default)</strong>
                          <div style={{ fontSize: "0.85em", color: "var(--text-muted)", marginTop: 4 }}>
                            Zero API setup — works out of the box with Google Search grounding.
                          </div>
                        </label>

                        <label style={radioCard(policy.ai_tier === "byok")}>
                          <input
                            type="radio"
                            checked={policy.ai_tier === "byok"}
                            onChange={() => setPolicy({ ...policy, ai_tier: "byok" })}
                          />{" "}
                          <strong>BYOK — Bring Your Own API Key (Optional / Advanced)</strong>
                          <div style={{ fontSize: "0.85em", color: "var(--text-muted)", marginTop: 4 }}>
                            Gemini, Claude, OpenAI, Grok, DeepSeek, Mistral, OpenRouter, Groq, or Custom (Ollama/vLLM).
                          </div>
                        </label>
                      </div>

                      {policy.ai_tier === "byok" && (() => {
                        const activeProv =
                          providerCatalog.find((p) => p.id === policy.byok_provider) ||
                          providerCatalog[0];
                        const modelList = activeProv?.models || [];
                        const effectiveModel = policy.byok_model || activeProv?.defaultModel || "";
                        return (
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14, marginBottom: 16 }}>
                            <div>
                              <label style={labelStyle}>Provider</label>
                              <select
                                value={policy.byok_provider}
                                onChange={(e) => {
                                  const nextId = e.target.value;
                                  const nextProv = providerCatalog.find((p) => p.id === nextId);
                                  setPolicy({
                                    ...policy,
                                    byok_provider: nextId,
                                    byok_model: nextProv?.defaultModel || "",
                                  });
                                  setCustomModelMode(Boolean(nextProv?.requiresBaseUrl));
                                }}
                                style={inputStyle}
                              >
                                {providerCatalog.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label style={labelStyle}>Model</label>
                              {modelList.length > 0 && !customModelMode ? (
                                <select
                                  value={
                                    modelList.some((m) => m.id === effectiveModel)
                                      ? effectiveModel
                                      : "__custom__"
                                  }
                                  onChange={(e) => {
                                    if (e.target.value === "__custom__") {
                                      setCustomModelMode(true);
                                    } else {
                                      setPolicy({ ...policy, byok_model: e.target.value });
                                    }
                                  }}
                                  style={inputStyle}
                                >
                                  {modelList.map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {m.label}
                                    </option>
                                  ))}
                                  <option value="__custom__">Other / Custom model ID…</option>
                                </select>
                              ) : (
                                <div style={{ display: "flex", gap: 6 }}>
                                  <input
                                    value={policy.byok_model || ""}
                                    onChange={(e) => setPolicy({ ...policy, byok_model: e.target.value })}
                                    placeholder={activeProv?.defaultModel || "e.g. llama3.3:70b or model-id"}
                                    style={inputStyle}
                                  />
                                  {modelList.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCustomModelMode(false);
                                        setPolicy({ ...policy, byok_model: activeProv?.defaultModel || "" });
                                      }}
                                      style={subtleBtnStyle}
                                    >
                                      List
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>

                            {activeProv?.requiresBaseUrl && (
                              <div>
                                <label style={labelStyle}>OpenAI-Compatible Base URL</label>
                                <input
                                  value={policy.byok_base_url || ""}
                                  onChange={(e) => setPolicy({ ...policy, byok_base_url: e.target.value })}
                                  placeholder="https://api.together.xyz/v1 or http://host:11434/v1"
                                  style={inputStyle}
                                />
                              </div>
                            )}

                            <div>
                              <label style={labelStyle}>
                                API Key{" "}
                                {policy.has_byok_api_key
                                  ? "(saved — enter new key to replace)"
                                  : activeProv?.requiresBaseUrl
                                  ? "(optional for local Ollama)"
                                  : ""}
                              </label>
                              <input
                                type="password"
                                value={byokKeyInput}
                                onChange={(e) => setByokKeyInput(e.target.value)}
                                placeholder={policy.has_byok_api_key ? "••••••••••••••••" : "Paste your API key"}
                                style={inputStyle}
                              />
                            </div>
                          </div>
                        );
                      })()}

                      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
                        {(() => {
                          const activeProv = providerCatalog.find(
                            (p) => p.id === policy.byok_provider
                          );
                          const supportsSearch =
                            policy.ai_tier === "managed" ||
                            Boolean(activeProv?.supportsWebGrounding);
                          return (
                            <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer", opacity: supportsSearch ? 1 : 0.6 }}>
                              <input
                                type="checkbox"
                                checked={policy.enable_web_grounding}
                                onChange={(e) =>
                                  setPolicy({ ...policy, enable_web_grounding: e.target.checked })
                                }
                              />
                              <span>
                                <strong>Enable Web Search Grounding</strong>{" "}
                                {supportsSearch
                                  ? "(Supported on Gemini, Claude, OpenAI, Grok, and OpenRouter)"
                                  : `(Not natively supported by ${activeProv?.label || policy.byok_provider} — ignored automatically)`}{" "}
                                — lets the AI look up unfamiliar websites, obscure magazines, or media titles.
                              </span>
                            </label>
                          );
                        })()}

                        {policy.ai_tier === "byok" && (
                          <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer" }}>
                            <input
                              type="checkbox"
                              checked={policy.managed_fallback_enabled}
                              onChange={(e) =>
                                setPolicy({ ...policy, managed_fallback_enabled: e.target.checked })
                              }
                            />
                            <span>
                              <strong>Use Managed Gemini as fallback</strong> if my BYOK key fails or runs
                              out of quota.
                            </span>
                          </label>
                        )}
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <button onClick={handleSavePolicy} disabled={policySaving} style={primaryBtnStyle}>
                          {policySaving ? "Saving…" : "Save Advanced Settings"}
                        </button>
                        {policyMsg && <span style={{ fontSize: "0.92em", color: "var(--text-muted)" }}>{policyMsg}</span>}
                      </div>
                    </div>
                  )}

                  {/* Layer 1 & Layer 2 Privacy / PII Redaction */}
                  {!isPartnerView && (
                    <div style={{ borderTop: "1px solid var(--border)", paddingTop: 18 }}>
                      <h3 style={{ marginTop: 0, fontWeight: 500 }}>
                        Privacy &amp; PII Redaction (Before AI Upload)
                      </h3>
                      <p style={{ color: "var(--text-muted)", marginTop: -6, fontSize: "0.92em" }}>
                        Strips personal information on-device and server-side before your daily log is
                        sent to the AI, without hiding domains, apps, or media titles needed for accurate review.
                      </p>

                      <label style={{ display: "flex", gap: 8, alignItems: "flex-start", cursor: "pointer", marginBottom: 14 }}>
                        <input
                          type="checkbox"
                          checked={policy.pii_scrubbing_enabled !== false}
                          onChange={(e) =>
                            setPolicy({ ...policy, pii_scrubbing_enabled: e.target.checked })
                          }
                          style={{ marginTop: 4 }}
                        />
                        <span>
                          <strong>Layer 1 — Automatic Safe PII Scrubbing (Recommended)</strong>
                          <div style={{ fontSize: "0.86em", color: "var(--text-muted)", marginTop: 2 }}>
                            Redacts emails, phone numbers, SSNs, credit cards, API tokens, street addresses,
                            OS usernames in paths, auth URL parameters, and private text on banking, webmail,
                            medical, and tax sites.
                          </div>
                        </span>
                      </label>

                      <div style={{ marginBottom: 12 }}>
                        <label style={labelStyle}>
                          Layer 2 — Personal Privacy Words (optional, comma-separated, max 15)
                        </label>
                        <input
                          value={personalTermsText}
                          onChange={(e) => setPersonalTermsText(e.target.value)}
                          placeholder="e.g. Jane Doe, Acme Corp, Oakwood Ave"
                          style={inputStyle}
                        />
                        <div style={{ fontSize: "0.82em", color: "var(--text-muted)", marginTop: 4 }}>
                          Replaced with <code>[PRIVATE]</code> inside titles, URL paths, and snippets only
                          (never redacts website domains or app names). Updating this list notifies your partner.
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <button onClick={handleSavePolicy} disabled={policySaving} style={primaryBtnStyle}>
                          {policySaving ? "Saving…" : "Save Privacy Settings"}
                        </button>
                        {policyMsg && <span style={{ fontSize: "0.92em", color: "var(--text-muted)" }}>{policyMsg}</span>}
                      </div>
                    </div>
                  )}

                  {/* Custom Watch-Outs & Partner-Approved AI Memory */}
                  <div style={{ borderTop: "1px solid var(--border)", paddingTop: 18 }}>
                    <h3 style={{ marginTop: 0, fontWeight: 500 }}>
                      Custom Watch-Outs &amp; Partner-Cleared AI Memory
                    </h3>
                    <p style={{ color: "var(--text-muted)", marginTop: -6, fontSize: "0.92em" }}>
                      Guide the daily AI reviewer with personal struggle triggers (<strong>Watch-Outs</strong>)
                      and partner-verified legitimate exceptions (<strong>Partner-Cleared</strong>).
                      Only the accountability partner can add Partner-Cleared exceptions.
                    </p>

                    {/* Existing Rules */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 10, margin: "16px 0 22px" }}>
                      {rules.length === 0 ? (
                        <div style={{ color: "var(--text-muted)", fontStyle: "italic" }}>
                          No custom prompts or partner exceptions added yet.
                        </div>
                      ) : (
                        rules.map((r) => (
                          <div
                            key={r.id}
                            style={{
                              padding: "12px 14px",
                              borderRadius: 8,
                              border: "1px solid var(--border)",
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "flex-start",
                              gap: 12,
                            }}
                          >
                            <div>
                              <span
                                style={{
                                  fontSize: "0.72em",
                                  textTransform: "uppercase",
                                  letterSpacing: "0.06em",
                                  padding: "2px 8px",
                                  borderRadius: 10,
                                  background:
                                    r.rule_type === "approved_exception"
                                      ? "#ecfdf5"
                                      : r.rule_type === "watch_out"
                                      ? "#fef2f2"
                                      : "#eff6ff",
                                  color:
                                    r.rule_type === "approved_exception"
                                      ? "#166534"
                                      : r.rule_type === "watch_out"
                                      ? "#991b1b"
                                      : "#1e40af",
                                }}
                              >
                                {r.rule_type.replace(/_/g, " ")}
                              </span>{" "}
                              <strong>{r.title}</strong>
                              <div style={{ color: "var(--text-muted)", marginTop: 4, fontSize: "0.94em" }}>
                                {r.instruction}
                              </div>
                              <div style={{ fontSize: "0.78em", color: "var(--text-light)", marginTop: 4 }}>
                                Added by {r.created_by_role} ({r.author_email})
                              </div>
                            </div>
                            {(isPartnerView || r.rule_type !== "approved_exception") && (
                              <button
                                onClick={() => handleDeleteRule(r.id)}
                                style={{ ...subtleBtnStyle, color: "#b91c1c" }}
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>

                    {/* Add Rule Form */}
                    <form onSubmit={handleAddRule} style={{ borderTop: "1px solid var(--border)", paddingTop: 16 }}>
                      <div style={{ fontWeight: 600, marginBottom: 10 }}>Add New AI Instruction</div>
                      <div style={{ display: "grid", gridTemplateColumns: "minmax(180px, 240px) 1fr", gap: 10, marginBottom: 10 }}>
                        <select
                          value={newRuleType}
                          onChange={(e) => setNewRuleType(e.target.value as any)}
                          style={inputStyle}
                        >
                          <option value="watch_out">Custom Watch-Out (Flag this)</option>
                          {isPartnerView && (
                            <option value="approved_exception">
                              Partner-Cleared Exception (Legitimate Use)
                            </option>
                          )}
                          <option value="general_context">General Background Context</option>
                        </select>
                        <input
                          value={newRuleTitle}
                          onChange={(e) => setNewRuleTitle(e.target.value)}
                          placeholder="Short label (e.g., Late-night social scrolling, or Work VM)"
                          style={inputStyle}
                        />
                      </div>
                      <textarea
                        value={newRuleInstr}
                        onChange={(e) => setNewRuleInstr(e.target.value)}
                        rows={2}
                        placeholder="Instruction for the AI reviewer…"
                        style={{ ...inputStyle, resize: "vertical", marginBottom: 10 }}
                      />
                      <button type="submit" disabled={addingRule} style={primaryBtnStyle}>
                        {addingRule ? "Adding…" : "Add to AI Memory"}
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══════════════ TAB 3: DEVICES & AUDITS ═══════════════ */}
        {tab === "devices" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div style={cardStyle}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
                <h2 style={{ margin: 0, fontWeight: 400 }}>Linked Devices</h2>
                <button onClick={() => router.push("/download")} style={primaryBtnStyle}>
                  &#11015; Download &amp; Install Logger
                </button>
              </div>
              {deviceActionMsg && (
                <div
                  style={{
                    padding: "10px 14px",
                    borderRadius: 8,
                    background: "rgba(201,168,76,0.12)",
                    marginBottom: 14,
                  }}
                >
                  {deviceActionMsg}
                </div>
              )}
              {devices.length === 0 ? (
                <p style={{ color: "var(--text-muted)" }}>
                  No devices linked yet. Install the Temperance v2 desktop logger (Linux/Windows) or
                  Android app and sign in to link it automatically.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {devices.map((d) => {
                    const isStopped = d.logging_status === "stopped_by_user";
                    return (
                      <div
                        key={d.id}
                        style={{
                          padding: 16,
                          borderRadius: 10,
                          border: "1px solid var(--border)",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: 12,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 600, fontSize: "1.08em" }}>
                            {d.name}{" "}
                            <span
                              style={{
                                fontSize: "0.74em",
                                padding: "2px 8px",
                                borderRadius: 10,
                                background: "var(--border-light)",
                                textTransform: "uppercase",
                              }}
                            >
                              {d.platform}
                            </span>
                          </div>
                          <div style={{ fontSize: "0.88em", color: "var(--text-muted)", marginTop: 4 }}>
                            Status:{" "}
                            <strong style={{ color: isStopped ? "#b91c1c" : "#166534" }}>
                              {isStopped ? "Stopped by User" : "Active Logging"}
                            </strong>{" "}
                            &middot; Last sync: {d.last_seen ? new Date(d.last_seen).toLocaleString() : "Never"}
                          </div>
                        </div>
                        {!isPartnerView && (
                          <button
                            onClick={() => handleToggleLogging(d)}
                            style={{
                              ...subtleBtnStyle,
                              borderColor: isStopped ? "#166534" : "#b91c1c",
                              color: isStopped ? "#166534" : "#b91c1c",
                            }}
                          >
                            {isStopped ? "Resume Logging" : "End Logging (Alerts Partner)"}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* App / Program Exemptions */}
            <div style={cardStyle}>
              <h2 style={{ marginTop: 0, fontWeight: 400 }}>
                Exempt Apps &amp; Programs
              </h2>
              <p style={{ color: "var(--text-muted)", marginTop: -6, fontSize: "0.94em" }}>
                Exempted apps skip window title capture and on-device OCR (useful for password managers,
                banking apps, or confidential work tools).{" "}
                <strong>
                  Every added or removed exemption immediately notifies your accountability partner
                </strong>{" "}
                and is visible in daily reviews.
              </p>

              {!isPartnerView && (
                <form
                  onSubmit={handleAddExemption}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "minmax(180px, 1.2fr) 130px minmax(180px, 1.3fr) auto",
                    gap: 10,
                    alignItems: "end",
                    marginBottom: 16,
                  }}
                >
                  <div>
                    <label style={{ display: "block", fontSize: "0.82em", color: "var(--text-muted)", marginBottom: 4 }}>
                      App / Process / Package Name
                    </label>
                    <input
                      value={exemptAppInput}
                      onChange={(e) => setExemptAppInput(e.target.value)}
                      placeholder="e.g. keepassxc, code, com.bank.app"
                      style={{ ...inputStyle, width: "100%" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "0.82em", color: "var(--text-muted)", marginBottom: 4 }}>
                      Platform
                    </label>
                    <select
                      value={exemptPlatform}
                      onChange={(e) => setExemptPlatform(e.target.value)}
                      style={{ ...inputStyle, width: "100%" }}
                    >
                      <option value="all">All Devices</option>
                      <option value="linux">Linux</option>
                      <option value="windows">Windows</option>
                      <option value="android">Android</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "0.82em", color: "var(--text-muted)", marginBottom: 4 }}>
                      Reason for Partner (optional)
                    </label>
                    <input
                      value={exemptReason}
                      onChange={(e) => setExemptReason(e.target.value)}
                      placeholder="e.g. Password manager / Work NDA"
                      style={{ ...inputStyle, width: "100%" }}
                    />
                  </div>
                  <button type="submit" disabled={exemptSaving} style={primaryBtnStyle}>
                    {exemptSaving ? "Saving…" : "Exempt App"}
                  </button>
                </form>
              )}

              {exemptMsg && (
                <div
                  style={{
                    padding: "8px 12px",
                    borderRadius: 8,
                    marginBottom: 14,
                    fontSize: "0.9em",
                    background: exemptMsg.startsWith("Error:")
                      ? "rgba(185,28,28,0.1)"
                      : "rgba(22,101,52,0.1)",
                    color: exemptMsg.startsWith("Error:") ? "#b91c1c" : "#166534",
                  }}
                >
                  {exemptMsg}
                </div>
              )}

              {exemptions.length === 0 ? (
                <div style={{ color: "var(--text-muted)", fontStyle: "italic" }}>
                  No apps exempted. All apps on linked devices are included in daily reviews.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {exemptions.map((ex) => (
                    <div
                      key={ex.id}
                      style={{
                        padding: "12px 14px",
                        borderRadius: 10,
                        border: ex.high_risk ? "1px solid rgba(185,28,28,0.45)" : "1px solid var(--border)",
                        background: ex.high_risk ? "rgba(185,28,28,0.04)" : "transparent",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 10,
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600 }}>
                          {ex.display_name}{" "}
                          {ex.app_identifier !== ex.display_name.toLowerCase() && (
                            <span style={{ fontWeight: 400, fontSize: "0.85em", color: "var(--text-muted)" }}>
                              ({ex.app_identifier})
                            </span>
                          )}{" "}
                          <span
                            style={{
                              fontSize: "0.72em",
                              padding: "2px 8px",
                              borderRadius: 10,
                              background: "var(--border-light)",
                              textTransform: "uppercase",
                              marginLeft: 4,
                            }}
                          >
                            {ex.platform}
                          </span>
                          {ex.high_risk && (
                            <span
                              style={{
                                fontSize: "0.72em",
                                padding: "2px 8px",
                                borderRadius: 10,
                                background: "rgba(185,28,28,0.14)",
                                color: "#b91c1c",
                                marginLeft: 6,
                              }}
                            >
                              Browser / Privacy Tool Risk
                            </span>
                          )}
                        </div>
                        {ex.reason && (
                          <div style={{ fontSize: "0.88em", color: "var(--text-muted)", marginTop: 3 }}>
                            Reason: {ex.reason}
                          </div>
                        )}
                      </div>
                      {!isPartnerView && (
                        <button
                          onClick={() => handleRemoveExemption(ex.id, ex.display_name)}
                          style={{
                            ...subtleBtnStyle,
                            fontSize: "0.85em",
                            borderColor: "#b91c1c",
                            color: "#b91c1c",
                          }}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* First-Time Onboarding Audits */}
            <div style={cardStyle}>
              <h2 style={{ marginTop: 0, fontWeight: 400 }}>
                Device Readiness &amp; Circumvention Risk Audits
              </h2>
              <p style={{ color: "var(--text-muted)", marginTop: -6 }}>
                Run the optional first-time scan from the Temperance desktop or mobile app to check
                for dual-boot partitions, VMs, unlogged browsers, VPNs, root, or mobile profiles.
              </p>

              {audits.length === 0 ? (
                <div style={{ color: "var(--text-muted)", fontStyle: "italic" }}>
                  No device readiness audits submitted yet.
                </div>
              ) : (
                audits.map((a) => (
                  <div
                    key={a.id}
                    style={{
                      border: "1px solid var(--border)",
                      borderRadius: 10,
                      padding: 16,
                      marginTop: 14,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                      <strong>
                        {a.device_name} ({a.platform})
                      </strong>
                      <span style={{ fontSize: "0.85em", color: "var(--text-muted)" }}>
                        {new Date(a.created_at).toLocaleDateString()} &middot; Readiness:{" "}
                        <strong>{a.data.overall_readiness || "reviewed"}</strong>
                      </span>
                    </div>
                    <p style={{ margin: "8px 0 12px", color: "var(--text-muted)" }}>{a.data.summary}</p>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {(a.data.findings || []).map((f) => {
                        const isResolved = Boolean(a.resolved_items?.[f.id]?.resolved);
                        return (
                          <label
                            key={f.id}
                            style={{
                              display: "flex",
                              gap: 10,
                              alignItems: "flex-start",
                              padding: "10px 12px",
                              borderRadius: 8,
                              background: "var(--bg)",
                              opacity: isResolved ? 0.65 : 1,
                              cursor: "pointer",
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={isResolved}
                              onChange={() => handleToggleAuditItem(a.id, f.id, isResolved)}
                              style={{ marginTop: 4 }}
                            />
                            <div>
                              <div>
                                <strong style={{ textDecoration: isResolved ? "line-through" : "none" }}>
                                  {f.title}
                                </strong>{" "}
                                <span style={{ fontSize: "0.78em", color: "var(--text-muted)" }}>
                                  [{f.severity.toUpperCase()}]
                                </span>
                              </div>
                              <div style={{ fontSize: "0.9em", color: "var(--text-muted)", marginTop: 2 }}>
                                {f.detail}
                              </div>
                              <div style={{ fontSize: "0.88em", marginTop: 4 }}>
                                <em>Recommendation:</em> {f.recommendation}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ═══════════════ TAB 4: PARTNER & NOTIFICATIONS ═══════════════ */}
        {tab === "settings" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {/* Notification Channels */}
            <div style={cardStyle}>
              <h2 style={{ marginTop: 0, fontWeight: 400 }}>
                Notification Channels (Email &amp; Push)
              </h2>
              <p style={{ color: "var(--text-muted)", marginTop: -6 }}>
                Choose how you want to receive daily reports and immediate alerts. Both email and
                browser push notifications can be enabled independently.
              </p>

              <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 18 }}>
                {[
                  ["notify_via_email", "Email notifications"],
                  ["notify_via_push", "Push notifications (Web / Mobile browser)"],
                  ["daily_report", "Daily accountability report ready"],
                  ["immediate_alerts", "Immediate alerts (logging stopped / tampering)"],
                  ["policy_changes", "Strictness & custom watch-out changes"],
                ].map(([key, label]) => (
                  <label key={key} style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={Boolean(notifPrefs[key])}
                      onChange={(e) =>
                        handleSaveNotifPrefs({ ...notifPrefs, [key]: e.target.checked })
                      }
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>

              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <button onClick={handleEnablePush} style={primaryBtnStyle}>
                  Enable Push on This Browser
                </button>
                <span style={{ fontSize: "0.88em", color: "var(--text-muted)" }}>
                  Active push devices: <strong>{pushSubs.length}</strong>
                </span>
              </div>
              {(notifMsg || pushMsg) && (
                <div style={{ marginTop: 10, fontSize: "0.9em", color: "var(--text-muted)" }}>
                  {pushMsg || notifMsg}
                </div>
              )}
            </div>

            {/* Accountability Partner Management (Bidirectional / Mutual) */}
            <div style={cardStyle}>
              <h2 style={{ marginTop: 0, fontWeight: 400 }}>My Accountability Partner</h2>
              <p style={{ color: "var(--text-muted)", marginTop: -6 }}>
                The person who receives your daily reports and can teach the AI about vetted exceptions.
              </p>

              {partner ? (
                <p>
                  Linked partner: <strong>{partner.email}</strong>
                </p>
              ) : (
                <form onSubmit={handleInvitePartner} style={{ display: "flex", gap: 10, flexWrap: "wrap", maxWidth: 520 }}>
                  <input
                    type="email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="partner@example.com"
                    style={{ ...inputStyle, flex: 1, minWidth: 220 }}
                  />
                  <button type="submit" style={primaryBtnStyle}>
                    Invite My Partner
                  </button>
                </form>
              )}
              {inviteMsg && <p style={{ color: "var(--text-muted)" }}>{inviteMsg}</p>}

              {/* Incoming offers from someone offering to be YOUR partner */}
              {pendingInvites.received.filter((i) => i.direction === "offer_to_partner").length > 0 && (
                <div style={{ marginTop: 18 }}>
                  <h4>People Offering to Be Your Partner</h4>
                  {pendingInvites.received
                    .filter((i) => i.direction === "offer_to_partner")
                    .map((inv) => (
                      <div
                        key={inv.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: 12,
                          border: "1px solid var(--border)",
                          borderRadius: 8,
                          marginBottom: 8,
                          flexWrap: "wrap",
                          gap: 8,
                        }}
                      >
                        <span>
                          <strong>{inv.from_email}</strong> offered to be your accountability partner
                        </span>
                        <div style={{ display: "flex", gap: 8 }}>
                          <button onClick={() => handleRespondInvite(inv.id, true)} style={primaryBtnStyle}>
                            Accept as My Partner
                          </button>
                          <button onClick={() => handleRespondInvite(inv.id, false)} style={subtleBtnStyle}>
                            Decline
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}

              {pendingInvites.sent.filter((s) => s.direction !== "offer_to_partner").length > 0 && (
                <div style={{ marginTop: 14, fontSize: "0.9em", color: "var(--text-muted)" }}>
                  Pending outgoing partner requests:{" "}
                  {pendingInvites.sent
                    .filter((s) => s.direction !== "offer_to_partner")
                    .map((s) => s.to_email)
                    .join(", ")}
                </div>
              )}
            </div>

            {/* Become Someone Else's Partner (always available, even if you already have a partner!) */}
            <div style={cardStyle}>
              <h2 style={{ marginTop: 0, fontWeight: 400 }}>Become Someone Else&apos;s Partner</h2>
              <p style={{ color: "var(--text-muted)", marginTop: -6 }}>
                You can be an accountability partner for other people even while you have your own
                partner. Offer to partner with someone below, or accept their invite.
              </p>

              {monitoredUsers.length > 0 && (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontWeight: 600, marginBottom: 8 }}>Currently Partnering For:</div>
                  {monitoredUsers.map((m) => (
                    <div
                      key={m.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "10px 14px",
                        border: "1px solid var(--border)",
                        borderRadius: 8,
                        marginBottom: 8,
                      }}
                    >
                      <span><strong>{m.email}</strong></span>
                      <button
                        onClick={async () => {
                          if (!isPartnerView) {
                            await fetch("/api/auth/switch-role", { method: "POST" });
                          }
                          router.push(`/dashboard?viewUser=${m.id}`);
                          router.refresh();
                        }}
                        style={subtleBtnStyle}
                      >
                        Open Partner View
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Incoming requests from someone asking YOU to be their partner */}
              {pendingInvites.received.filter((i) => i.direction !== "offer_to_partner").length > 0 && (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontWeight: 600, marginBottom: 8 }}>Pending Requests Asking You to Partner:</div>
                  {pendingInvites.received
                    .filter((i) => i.direction !== "offer_to_partner")
                    .map((inv) => (
                      <div
                        key={inv.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: 12,
                          border: "1px solid var(--border)",
                          borderRadius: 8,
                          marginBottom: 8,
                          flexWrap: "wrap",
                          gap: 8,
                        }}
                      >
                        <span>
                          <strong>{inv.from_email}</strong> invited you to be their accountability partner
                        </span>
                        <div style={{ display: "flex", gap: 8 }}>
                          <button onClick={() => handleRespondInvite(inv.id, true)} style={primaryBtnStyle}>
                            Accept
                          </button>
                          <button onClick={() => handleRespondInvite(inv.id, false)} style={subtleBtnStyle}>
                            Decline
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}

              <form onSubmit={handleOfferToPartner} style={{ display: "flex", gap: 10, flexWrap: "wrap", maxWidth: 560 }}>
                <input
                  type="email"
                  value={offerEmail}
                  onChange={(e) => setOfferEmail(e.target.value)}
                  placeholder="friend@example.com (offer to be their partner)"
                  style={{ ...inputStyle, flex: 1, minWidth: 240 }}
                />
                <button type="submit" style={primaryBtnStyle}>
                  Offer to Be Their Partner
                </button>
              </form>
              {offerMsg && <p style={{ color: "var(--text-muted)", marginBottom: 0 }}>{offerMsg}</p>}

              {pendingInvites.sent.filter((s) => s.direction === "offer_to_partner").length > 0 && (
                <div style={{ marginTop: 12, fontSize: "0.9em", color: "var(--text-muted)" }}>
                  Pending offers you sent:{" "}
                  {pendingInvites.sent
                    .filter((s) => s.direction === "offer_to_partner")
                    .map((s) => s.to_email)
                    .join(", ")}
                </div>
              )}
            </div>

            {/* Account & Security */}
            <div style={cardStyle}>
              <h2 style={{ marginTop: 0, fontWeight: 400 }}>Account &amp; Security</h2>
              <p style={{ color: "var(--text-muted)", marginTop: -6 }}>
                Signed in as <strong>{user.email}</strong>. Update your password or permanently
                delete your account and all stored data.
              </p>

              <form onSubmit={handleChangePassword} style={{ maxWidth: 460, marginBottom: 22 }}>
                <div style={{ fontWeight: 600, marginBottom: 8 }}>Change Password</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <input
                    type="password"
                    value={curPw}
                    onChange={(e) => setCurPw(e.target.value)}
                    placeholder="Current password"
                    required
                    style={inputStyle}
                  />
                  <input
                    type="password"
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    placeholder="New password (at least 8 characters)"
                    required
                    minLength={8}
                    style={inputStyle}
                  />
                  <div>
                    <button type="submit" style={primaryBtnStyle}>
                      Update Password
                    </button>
                  </div>
                </div>
                {pwMsg && (
                  <p style={{ marginTop: 8, fontSize: "0.9em", color: pwMsg.startsWith("Error:") ? "#b91c1c" : "#166534" }}>
                    {pwMsg}
                  </p>
                )}
              </form>

              <div style={{ borderTop: "1px solid var(--border)", paddingTop: 16 }}>
                <div style={{ fontWeight: 600, color: "#b91c1c", marginBottom: 6 }}>Delete Account</div>
                <p style={{ margin: "0 0 10px", fontSize: "0.9em", color: "var(--text-muted)" }}>
                  Permanently removes your account, linked devices, daily reports, and settings.
                  Your accountability partner will be notified.
                </p>
                {!showDeleteConfirm ? (
                  <button
                    type="button"
                    onClick={() => setShowDeleteConfirm(true)}
                    style={{ ...subtleBtnStyle, borderColor: "#b91c1c", color: "#b91c1c" }}
                  >
                    Delete My Account…
                  </button>
                ) : (
                  <form onSubmit={handleDeleteAccount} style={{ display: "flex", gap: 10, flexWrap: "wrap", maxWidth: 480 }}>
                    <input
                      type="password"
                      value={delPw}
                      onChange={(e) => setDelPw(e.target.value)}
                      placeholder="Confirm password to delete"
                      required
                      style={{ ...inputStyle, flex: 1, minWidth: 200 }}
                    />
                    <button
                      type="submit"
                      style={{ ...primaryBtnStyle, background: "#b91c1c", color: "#fff" }}
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => { setShowDeleteConfirm(false); setDelPw(""); setDelMsg(""); }}
                      style={subtleBtnStyle}
                    >
                      Cancel
                    </button>
                  </form>
                )}
                {delMsg && <p style={{ marginTop: 8, fontSize: "0.9em", color: "#b91c1c" }}>{delMsg}</p>}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

// ── Reusable Report Finding Card with User Context + Partner "Teach AI" ─────

function ReportFindingCard({
  reportId,
  itemId,
  title,
  meta,
  body,
  extra,
  notes,
  isPartnerView,
  activeNoteKey,
  noteMode,
  noteText,
  ruleTitleDraft,
  savingNote,
  onOpenNote,
  onCancelNote,
  onNoteTextChange,
  onRuleTitleChange,
  onSubmitNote,
}: {
  reportId: number;
  itemId: string;
  title: string;
  meta: string;
  body: string;
  extra?: string;
  notes: ReportNote[];
  isPartnerView: boolean;
  activeNoteKey: string | null;
  noteMode: "user_context" | "partner_discussed" | "partner_approved_exception";
  noteText: string;
  ruleTitleDraft: string;
  savingNote: boolean;
  onOpenNote: (mode: "user_context" | "partner_discussed" | "partner_approved_exception") => void;
  onCancelNote: () => void;
  onNoteTextChange: (v: string) => void;
  onRuleTitleChange: (v: string) => void;
  onSubmitNote: () => void;
}) {
  const isOpen = activeNoteKey === `${reportId}:${itemId}`;

  return (
    <div
      style={{
        padding: 14,
        borderRadius: 8,
        background: "var(--bg)",
        marginBottom: 12,
        border: "1px solid var(--border-light)",
      }}
    >
      <div style={{ fontWeight: 600, fontSize: "1.03em" }}>{title}</div>
      <div style={{ fontSize: "0.82em", color: "var(--text-muted)", margin: "2px 0 8px" }}>
        {meta}
      </div>
      <div style={{ lineHeight: 1.5 }}>{body}</div>
      {extra && (
        <div
          style={{
            marginTop: 8,
            fontSize: "0.9em",
            color: "var(--text-muted)",
            whiteSpace: "pre-line",
          }}
        >
          {extra}
        </div>
      )}

      {/* Existing notes thread */}
      {notes.length > 0 && (
        <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid var(--border)" }}>
          {notes.map((n) => (
            <div key={n.id} style={{ fontSize: "0.88em", marginBottom: 6 }}>
              <strong style={{ color: n.author_role === "partner" ? "#166534" : "var(--gold)" }}>
                {n.note_type === "partner_approved_exception"
                  ? "Partner Cleared & Taught AI"
                  : n.author_role === "partner"
                  ? "Partner Note"
                  : "User Context"}
                :
              </strong>{" "}
              {n.note_text}
            </div>
          ))}
        </div>
      )}

      {/* Actions */}
      <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
        {!isPartnerView ? (
          <button onClick={() => onOpenNote("user_context")} style={subtleBtnStyle}>
            Add Context Note
          </button>
        ) : (
          <>
            <button onClick={() => onOpenNote("partner_discussed")} style={subtleBtnStyle}>
              Mark Discussed
            </button>
            <button
              onClick={() => onOpenNote("partner_approved_exception")}
              style={{ ...subtleBtnStyle, borderColor: "#166534", color: "#166534" }}
            >
              Legitimate Use — Teach AI
            </button>
          </>
        )}
      </div>

      {isOpen && (
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
          {noteMode === "partner_approved_exception" && (
            <input
              value={ruleTitleDraft}
              onChange={(e) => onRuleTitleChange(e.target.value)}
              placeholder="Exception name (e.g., VirtualBox for Work)"
              style={{ ...inputStyle, marginBottom: 8 }}
            />
          )}
          <textarea
            value={noteText}
            onChange={(e) => onNoteTextChange(e.target.value)}
            rows={2}
            placeholder={
              noteMode === "partner_approved_exception"
                ? "Tell the AI why this is legitimate so it doesn't repeatedly flag routine usage…"
                : noteMode === "partner_discussed"
                ? "Optional follow-up note…"
                : "Share honest context with your partner…"
            }
            style={{ ...inputStyle, marginBottom: 8, resize: "vertical" }}
          />
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={onSubmitNote} disabled={savingNote} style={primaryBtnStyle}>
              {savingNote
                ? "Saving…"
                : noteMode === "partner_approved_exception"
                ? "Save & Teach AI"
                : "Save Note"}
            </button>
            <button onClick={onCancelNote} style={subtleBtnStyle}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

// ── Shared Styles ────────────────────────────────────────────────────────────

const cardStyle: React.CSSProperties = {
  background: "var(--bg-card)",
  border: "1px solid var(--border)",
  borderRadius: 12,
  padding: "22px 24px",
  boxShadow: "0 2px 12px var(--shadow)",
};

const primaryBtnStyle: React.CSSProperties = {
  padding: "9px 18px",
  borderRadius: 8,
  border: "none",
  background: "#1a1a2e",
  color: "#fff",
  fontFamily: "inherit",
  fontSize: "0.95em",
  cursor: "pointer",
};

const subtleBtnStyle: React.CSSProperties = {
  padding: "6px 12px",
  borderRadius: 7,
  border: "1px solid var(--border)",
  background: "transparent",
  color: "var(--text)",
  fontFamily: "inherit",
  fontSize: "0.88em",
  cursor: "pointer",
};

const headerBtn: React.CSSProperties = {
  padding: "7px 14px",
  borderRadius: 8,
  border: "1px solid rgba(255,255,255,0.22)",
  background: "rgba(255,255,255,0.08)",
  color: "#fff",
  fontFamily: "inherit",
  fontSize: "0.88em",
  cursor: "pointer",
};

const headerSelect: React.CSSProperties = {
  padding: "7px 12px",
  borderRadius: 8,
  border: "1px solid rgba(201,168,76,0.45)",
  background: "rgba(255,255,255,0.12)",
  color: "#fff",
  fontFamily: "inherit",
  fontSize: "0.88em",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "9px 12px",
  borderRadius: 8,
  border: "1px solid var(--input-border)",
  background: "var(--bg-input)",
  color: "var(--text)",
  fontFamily: "inherit",
  fontSize: "0.95em",
};

const labelStyle: React.CSSProperties = {
  display: "block",
  fontSize: "0.85em",
  color: "var(--text-muted)",
  marginBottom: 4,
};

function radioCard(active: boolean): React.CSSProperties {
  return {
    flex: "1 1 240px",
    padding: 14,
    borderRadius: 10,
    border: active ? "2px solid var(--gold)" : "1px solid var(--border)",
    background: active ? "rgba(201,168,76,0.08)" : "transparent",
    cursor: "pointer",
  };
}
