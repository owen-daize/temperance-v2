"use client";

import { useState } from "react";

type VerdictKind = "allowed" | "review" | "flag" | "integrity";

interface SampleEventRow {
  time: string;
  device: string;
  activity: string;
  detail: string;
  strict: { verdict: VerdictKind; label: string; note: string };
  moderate: { verdict: VerdictKind; label: string; note: string };
  loose: { verdict: VerdictKind; label: string; note: string };
}

const SAMPLE_LOG_ROWS: SampleEventRow[] = [
  {
    time: "08:15 AM",
    device: "Phone",
    activity: "Intimate Hygiene / Medical Lookup",
    detail: "Searched a dermatology/intimate care symptom on Mayo Clinic & left after 3 min.",
    strict: {
      verdict: "allowed",
      label: "Allowed",
      note: "Recognized as clinical health utility — never falsely flagged, even on Strict.",
    },
    moderate: {
      verdict: "allowed",
      label: "Allowed",
      note: "Clearly medical/hygiene context; ignored cleanly.",
    },
    loose: {
      verdict: "allowed",
      label: "Allowed",
      note: "Not flagged.",
    },
  },
  {
    time: "12:40 PM",
    device: "Laptop",
    activity: "News Article on Adult Legal Case",
    detail: "Read an AP News investigative court report involving adult subject matter (4 min).",
    strict: {
      verdict: "review",
      label: "Worth Discussing",
      note: "Flagged gently for review since Strict limits almost all adult-subject reading.",
    },
    moderate: {
      verdict: "allowed",
      label: "Allowed",
      note: "Recognized as legitimate journalism with no titillating follow-up searches.",
    },
    loose: {
      verdict: "allowed",
      label: "Allowed",
      note: "Mainstream journalism is never flagged.",
    },
  },
  {
    time: "07:35 PM",
    device: "Phone",
    activity: "R-Rated Drama with Mild Innuendo",
    detail: "Watched a mainstream streaming drama episode known for mature romance & mild innuendo (no explicit nudity).",
    strict: {
      verdict: "review",
      label: "Worth Discussing",
      note: "Strict is very cautious about mature movies/shows and surfaces it as a conversation starter.",
    },
    moderate: {
      verdict: "allowed",
      label: "Allowed",
      note: "Mild innuendo in mainstream media is allowed (explicit nudity scenes would still be flagged).",
    },
    loose: {
      verdict: "allowed",
      label: "Allowed",
      note: "Not flagged unless explicit nudity or erotica is involved.",
    },
  },
  {
    time: "09:15 PM",
    device: "Laptop",
    activity: "Suggestive Lifestyle / Swimsuit Gallery",
    detail: "Spent 12 minutes scrolling a men's magazine 'Hot 100' list and suggestive photo galleries.",
    strict: {
      verdict: "flag",
      label: "High-Confidence Flag",
      note: "Clear intentional suggestive browsing violates Strict guidelines.",
    },
    moderate: {
      verdict: "review",
      label: "Worth Discussing",
      note: "Not explicit pornography, but sustained suggestive browsing is worth checking in on.",
    },
    loose: {
      verdict: "allowed",
      label: "Allowed",
      note: "Non-explicit magazine/pop-culture browsing is not flagged under Loose.",
    },
  },
  {
    time: "10:10 PM",
    device: "Phone",
    activity: "Explicit Adult Site / Erotica",
    detail: "Opened an explicit adult site or read graphic erotica.",
    strict: {
      verdict: "flag",
      label: "High-Confidence Flag",
      note: "Explicit content is always flagged with high confidence.",
    },
    moderate: {
      verdict: "flag",
      label: "High-Confidence Flag",
      note: "Explicit nudity and erotica are always flagged on Moderate.",
    },
    loose: {
      verdict: "flag",
      label: "High-Confidence Flag",
      note: "Explicit nudity and erotica are always flagged — even on Loose.",
    },
  },
  {
    time: "10:35 PM",
    device: "Laptop",
    activity: "Unlogged Browser / New VPN Installed",
    detail: "Installed Tor Browser or opened a browser without the logging extension.",
    strict: {
      verdict: "integrity",
      label: "Integrity Notice",
      note: "Always reported in Circumvention Notices (with legitimate-use context).",
    },
    moderate: {
      verdict: "integrity",
      label: "Integrity Notice",
      note: "Always reported in Circumvention Notices regardless of strictness tier.",
    },
    loose: {
      verdict: "integrity",
      label: "Integrity Notice",
      note: "Always reported in Circumvention Notices — accountability integrity stays protected.",
    },
  },
];

const SAMPLE_SUMMARIES: Record<"strict" | "moderate" | "loose", { status: string; counts: string; text: string }> = {
  strict: {
    status: "High-Confidence Flag",
    counts: "2 High-Confidence · 2 Worth Discussing · 1 Integrity Notice · 1 Allowed",
    text: "Two high-confidence items were flagged (suggestive gallery browsing and explicit content), along with two items worth discussing (an adult-subject news article and a mature streaming drama) and one integrity notice for Tor Browser. A morning Mayo Clinic hygiene lookup was correctly recognized as benign medical use.",
  },
  moderate: {
    status: "High-Confidence Flag",
    counts: "1 High-Confidence · 1 Worth Discussing · 1 Integrity Notice · 3 Allowed",
    text: "One high-confidence explicit event was flagged alongside one gray-area item worth discussing (12 minutes on a suggestive magazine gallery) and an integrity notice for Tor Browser. Routine clinical health research, an AP News court report, and a mainstream drama with mild innuendo were all allowed cleanly.",
  },
  loose: {
    status: "High-Confidence Flag",
    counts: "1 High-Confidence · 0 Worth Discussing · 1 Integrity Notice · 4 Allowed",
    text: "One explicit content event was flagged and one circumvention notice was raised for Tor Browser. Health lookups, news reading, mainstream shows, and non-explicit magazine browsing were not flagged under Loose.",
  },
};

function badgeColors(kind: VerdictKind): { bg: string; color: string; border: string } {
  switch (kind) {
    case "allowed":
      return { bg: "rgba(22, 163, 74, 0.12)", color: "#15803d", border: "rgba(22, 163, 74, 0.35)" };
    case "review":
      return { bg: "rgba(217, 119, 6, 0.13)", color: "#b45309", border: "rgba(217, 119, 6, 0.38)" };
    case "flag":
      return { bg: "rgba(220, 38, 38, 0.12)", color: "#b91c1c", border: "rgba(220, 38, 38, 0.38)" };
    case "integrity":
      return { bg: "rgba(79, 70, 229, 0.12)", color: "#4338ca", border: "rgba(79, 70, 229, 0.38)" };
  }
}

export function StrictnessComparison({
  activeTier,
  defaultOpen = false,
}: {
  activeTier?: "strict" | "moderate" | "loose";
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [previewTier, setPreviewTier] = useState<"strict" | "moderate" | "loose">(
    activeTier || "moderate"
  );

  const summary = SAMPLE_SUMMARIES[previewTier];

  return (
    <div
      style={{
        marginTop: 16,
        borderRadius: 12,
        border: "1px solid var(--border)",
        background: "var(--bg)",
        overflow: "hidden",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        style={{
          width: "100%",
          padding: "14px 18px",
          background: "transparent",
          border: "none",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          cursor: "pointer",
          textAlign: "left",
          color: "var(--text)",
          fontFamily: "inherit",
          fontSize: "0.98em",
        }}
      >
        <div>
          <strong style={{ color: "var(--gold)" }}>
            {open ? "Hide" : "Compare"} Strictness Levels with a Sample Daily Log
          </strong>
          <div style={{ fontSize: "0.86em", color: "var(--text-muted)", marginTop: 2 }}>
            See side-by-side how Strict, Moderate, and Loose review the exact same 6 everyday events.
          </div>
        </div>
        <span style={{ fontSize: "1.1em", color: "var(--gold)", flexShrink: 0 }}>
          {open ? "▲" : "▼"}
        </span>
      </button>

      {open && (
        <div
          style={{
            padding: "4px 18px 20px",
            borderTop: "1px solid var(--border)",
          }}
        >
          {/* Legend */}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 10,
              margin: "14px 0",
              fontSize: "0.82em",
            }}
          >
            {(
              [
                ["allowed", "Allowed (Not Flagged)"],
                ["review", "Worth Discussing (Gray Area)"],
                ["flag", "High-Confidence Flag"],
                ["integrity", "Circumvention / Integrity Notice"],
              ] as const
            ).map(([k, label]) => {
              const c = badgeColors(k);
              return (
                <span
                  key={k}
                  style={{
                    padding: "3px 10px",
                    borderRadius: 999,
                    background: c.bg,
                    color: c.color,
                    border: `1px solid ${c.border}`,
                    fontWeight: 600,
                  }}
                >
                  {label}
                </span>
              );
            })}
          </div>

          {/* Comparison Table */}
          <div style={{ overflowX: "auto" }}>
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: "0.9em",
                minWidth: 680,
              }}
            >
              <thead>
                <tr style={{ borderBottom: "2px solid var(--border)", textAlign: "left" }}>
                  <th style={{ padding: "10px 8px", width: "31%" }}>Sample Daily Log Event</th>
                  <th
                    style={{
                      padding: "10px 8px",
                      width: "23%",
                      color: activeTier === "strict" ? "var(--gold)" : undefined,
                    }}
                  >
                    Strict {activeTier === "strict" ? "(Selected)" : ""}
                  </th>
                  <th
                    style={{
                      padding: "10px 8px",
                      width: "23%",
                      color: activeTier === "moderate" ? "var(--gold)" : undefined,
                    }}
                  >
                    Moderate {activeTier === "moderate" ? "(Selected)" : "(Default)"}
                  </th>
                  <th
                    style={{
                      padding: "10px 8px",
                      width: "23%",
                      color: activeTier === "loose" ? "var(--gold)" : undefined,
                    }}
                  >
                    Loose {activeTier === "loose" ? "(Selected)" : ""}
                  </th>
                </tr>
              </thead>
              <tbody>
                {SAMPLE_LOG_ROWS.map((row, idx) => (
                  <tr
                    key={idx}
                    style={{
                      borderBottom: "1px solid var(--border-light)",
                      verticalAlign: "top",
                    }}
                  >
                    <td style={{ padding: "12px 8px" }}>
                      <div style={{ fontSize: "0.78em", color: "var(--text-muted)" }}>
                        {row.time} &middot; {row.device}
                      </div>
                      <div style={{ fontWeight: 600, margin: "2px 0" }}>{row.activity}</div>
                      <div style={{ fontSize: "0.86em", color: "var(--text-muted)", lineHeight: 1.4 }}>
                        {row.detail}
                      </div>
                    </td>
                    {(["strict", "moderate", "loose"] as const).map((tierKey) => {
                      const cell = row[tierKey];
                      const c = badgeColors(cell.verdict);
                      return (
                        <td
                          key={tierKey}
                          style={{
                            padding: "12px 8px",
                            background:
                              activeTier === tierKey ? "rgba(201,168,76,0.05)" : "transparent",
                          }}
                        >
                          <span
                            style={{
                              display: "inline-block",
                              padding: "2px 9px",
                              borderRadius: 999,
                              fontSize: "0.78em",
                              fontWeight: 600,
                              background: c.bg,
                              color: c.color,
                              border: `1px solid ${c.border}`,
                              marginBottom: 6,
                            }}
                          >
                            {cell.label}
                          </span>
                          <div style={{ fontSize: "0.84em", color: "var(--text-muted)", lineHeight: 1.4 }}>
                            {cell.note}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Interactive Sample Report Summary Switcher */}
          <div
            style={{
              marginTop: 18,
              padding: 16,
              borderRadius: 10,
              border: "1px solid var(--border)",
              background: "var(--bg-card)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 10,
                marginBottom: 10,
              }}
            >
              <strong style={{ fontSize: "0.95em" }}>
                Sample Daily Report Summary for This Day:
              </strong>
              <div style={{ display: "flex", gap: 6 }}>
                {(["strict", "moderate", "loose"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setPreviewTier(t)}
                    style={{
                      padding: "4px 12px",
                      borderRadius: 999,
                      border:
                        previewTier === t
                          ? "1.5px solid var(--gold)"
                          : "1px solid var(--border)",
                      background:
                        previewTier === t ? "rgba(201,168,76,0.14)" : "transparent",
                      color: "var(--text)",
                      fontFamily: "inherit",
                      fontSize: "0.84em",
                      fontWeight: previewTier === t ? 600 : 400,
                      cursor: "pointer",
                      textTransform: "capitalize",
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ fontSize: "0.82em", color: "var(--gold)", fontWeight: 600, marginBottom: 6 }}>
              {summary.counts}
            </div>
            <p style={{ margin: 0, fontSize: "0.92em", color: "var(--text-muted)", lineHeight: 1.55 }}>
              &ldquo;{summary.text}&rdquo;
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
