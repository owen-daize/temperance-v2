import { NextRequest, NextResponse } from "next/server";
export const dynamic = "force-dynamic";
import { getCurrentUser, getMonitoredUsers } from "@/lib/auth";
import { queryAll, queryOne, execute } from "@/lib/db";
import { encrypt } from "@/lib/crypto";
import { sanitizePersonalTerms } from "@/lib/pii";
import {
  getAiUserSettings,
  validateSafeExternalBaseUrl,
  STRICTNESS_DESCRIPTIONS,
  BYOK_PROVIDERS,
  VALID_BYOK_PROVIDERS,
  VICE_CATEGORIES,
  VALID_VICE_CATEGORIES,
  type ViceCategory,
} from "@/lib/ai-review";
import { dispatchImmediatePartnerAlert } from "@/lib/notify";

const STRICTNESS_RANK: Record<string, number> = {
  loose: 1,
  moderate: 2,
  strict: 3,
};

async function resolveTargetUser(user: { id: number; role: string }, viewUser?: number | null) {
  if (user.role !== "partner") return { targetUserId: user.id, isPartner: false };
  const monitored = await getMonitoredUsers(user.id);
  const legacy = await queryAll("SELECT id, email FROM users WHERE partner_id = ?", [user.id]);
  for (const r of legacy) {
    const id = Number(r.id);
    if (!monitored.some((m) => m.id === id)) monitored.push({ id, email: String(r.email) });
  }
  if (monitored.length === 0) return { targetUserId: 0, isPartner: true };
  const target = viewUser && monitored.some((m) => m.id === viewUser) ? viewUser : monitored[0].id;
  return { targetUserId: target, isPartner: true };
}

/**
 * GET /api/v2/policy?viewUser=<id>
 * Returns strictness level, schedule, and Dual-Tier AI config (never returns plaintext API key!).
 */
export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const viewUser = searchParams.get("viewUser") ? Number(searchParams.get("viewUser")) : null;
    const { targetUserId } = await resolveTargetUser(user, viewUser);
    if (!targetUserId) {
      return NextResponse.json({ settings: null });
    }

    const s = await getAiUserSettings(targetUserId);

    return NextResponse.json({
      settings: {
        strictness_level: s.strictness_level,
        enabled_categories: s.enabled_categories,
        ai_tier: s.ai_tier,
        byok_provider: s.byok_provider,
        byok_model: s.byok_model || "",
        byok_base_url: s.byok_base_url || "",
        has_byok_api_key: Boolean(s.byok_api_key),
        managed_fallback_enabled: s.managed_fallback_enabled,
        enable_web_grounding: s.enable_web_grounding,
        pii_scrubbing_enabled: s.pii_scrubbing_enabled,
        personal_redaction_terms: s.personal_redaction_terms,
        report_hour: s.report_hour,
        timezone: s.timezone,
        server_managed_available: Boolean(process.env.AI_PROVIDER_KEY),
      },
      providers: BYOK_PROVIDERS,
      vice_categories: VICE_CATEGORIES.map(({ id, label, description }) => ({
        id,
        label,
        description,
      })),
      rubrics: STRICTNESS_DESCRIPTIONS,
    });
  } catch (err: any) {
    console.error("GET /api/v2/policy error:", err);
    return NextResponse.json({ error: err?.message || "Failed" }, { status: 500 });
  }
}

/**
 * PUT /api/v2/policy
 * Updates the user's strictness tier, AI tier (Free BYOK vs Managed Gemini),
 * BYOK key/provider/model, web grounding, and report time/timezone.
 *
 * If the user LOWERS strictness (e.g. strict -> moderate or moderate -> loose),
 * immediately notifies their accountability partner.
 */
export async function PUT(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

    const body = await req.json();
    const existing = await getAiUserSettings(user.id);

    const strictness = ["strict", "moderate", "loose"].includes(body?.strictness_level)
      ? body.strictness_level
      : existing.strictness_level;
    let enabledCategories: ViceCategory[] = existing.enabled_categories;
    if (Array.isArray(body?.enabled_categories)) {
      const cleaned = Array.from(
        new Set(
          body.enabled_categories
            .map(String)
            .filter((c: string) => VALID_VICE_CATEGORIES.has(c))
        )
      ) as ViceCategory[];
      if (cleaned.length > 0) enabledCategories = cleaned;
    }
    const aiTier = ["byok", "managed"].includes(body?.ai_tier)
      ? body.ai_tier
      : existing.ai_tier;
    const byokProvider = VALID_BYOK_PROVIDERS.has(String(body?.byok_provider || ""))
      ? body.byok_provider
      : existing.byok_provider;
    const byokModel =
      typeof body?.byok_model === "string"
        ? body.byok_model.trim().slice(0, 120) || null
        : existing.byok_model;
    let byokBaseUrl = existing.byok_base_url;
    if (typeof body?.byok_base_url === "string") {
      const trimmedUrl = body.byok_base_url.trim().slice(0, 300);
      if (trimmedUrl) {
        const urlErr = validateSafeExternalBaseUrl(trimmedUrl);
        if (urlErr) {
          return NextResponse.json({ error: urlErr }, { status: 400 });
        }
      }
      byokBaseUrl = trimmedUrl || null;
    }

    // Only overwrite stored API key if caller explicitly sends a new one (or clears it)
    let encryptedKey: string | null = existing.byok_api_key
      ? encrypt(existing.byok_api_key)
      : null;
    if (typeof body?.byok_api_key === "string") {
      const trimmed = body.byok_api_key.trim();
      if (trimmed.length > 0) {
        encryptedKey = encrypt(trimmed);
      } else if (body?.clear_byok_key === true) {
        encryptedKey = null;
      }
    }

    const managedFallback =
      typeof body?.managed_fallback_enabled === "boolean"
        ? body.managed_fallback_enabled
          ? 1
          : 0
        : existing.managed_fallback_enabled
        ? 1
        : 0;
    const enableGrounding =
      typeof body?.enable_web_grounding === "boolean"
        ? body.enable_web_grounding
          ? 1
          : 0
        : existing.enable_web_grounding
        ? 1
        : 0;
    const piiScrubbingEnabled =
      typeof body?.pii_scrubbing_enabled === "boolean"
        ? body.pii_scrubbing_enabled
          ? 1
          : 0
        : existing.pii_scrubbing_enabled
        ? 1
        : 0;
    const personalTerms = Array.isArray(body?.personal_redaction_terms)
      ? sanitizePersonalTerms(body.personal_redaction_terms)
      : existing.personal_redaction_terms;
    const encryptedPersonalTerms = encrypt(JSON.stringify(personalTerms));
    const reportHour =
      typeof body?.report_hour === "number" && body.report_hour >= 0 && body.report_hour <= 23
        ? Math.floor(body.report_hour)
        : existing.report_hour;
    const timezone =
      typeof body?.timezone === "string" && body.timezone.trim().length > 0
        ? body.timezone.trim().slice(0, 64)
        : existing.timezone;

    const now = new Date().toISOString();

    await execute(
      `INSERT INTO ai_user_settings (
         user_id, strictness_level, enabled_categories, ai_tier, byok_provider, byok_model, byok_base_url, byok_api_key,
         managed_fallback_enabled, enable_web_grounding, pii_scrubbing_enabled, personal_redaction_terms,
         report_hour, timezone, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         strictness_level=excluded.strictness_level,
         enabled_categories=excluded.enabled_categories,
         ai_tier=excluded.ai_tier,
         byok_provider=excluded.byok_provider,
         byok_model=excluded.byok_model,
         byok_base_url=excluded.byok_base_url,
         byok_api_key=excluded.byok_api_key,
         managed_fallback_enabled=excluded.managed_fallback_enabled,
         enable_web_grounding=excluded.enable_web_grounding,
         pii_scrubbing_enabled=excluded.pii_scrubbing_enabled,
         personal_redaction_terms=excluded.personal_redaction_terms,
         report_hour=excluded.report_hour,
         timezone=excluded.timezone,
         updated_at=excluded.updated_at`,
      [
        user.id,
        strictness,
        JSON.stringify(enabledCategories),
        aiTier,
        byokProvider,
        byokModel,
        byokBaseUrl,
        encryptedKey,
        managedFallback,
        enableGrounding,
        piiScrubbingEnabled,
        encryptedPersonalTerms,
        reportHour,
        timezone,
        now,
      ]
    );

    // Notify partner transparently if personal redaction terms changed
    const prevTermsSig = JSON.stringify(existing.personal_redaction_terms.map((t) => t.toLowerCase()).sort());
    const nextTermsSig = JSON.stringify(personalTerms.map((t) => t.toLowerCase()).sort());
    if (prevTermsSig !== nextTermsSig) {
      await dispatchImmediatePartnerAlert(user.id, {
        subject: `${user.email} updated Personal Privacy Redaction terms`,
        headline: `Personal Privacy Redaction Updated (${personalTerms.length} term${personalTerms.length === 1 ? "" : "s"})`,
        detail: `${user.email} updated their personal PII redaction list (${personalTerms.length} custom term(s) active). Note: Personal redaction only scrubs titles, URL paths, and snippets — website domains and app names are never redacted.`,
        severity: "info",
        mandatory: true,
      });
    }

    // Notify partner if any previously enabled vice category was turned off
    const removedVices = existing.enabled_categories.filter(
      (c) => !enabledCategories.includes(c)
    );
    if (removedVices.length > 0) {
      await dispatchImmediatePartnerAlert(user.id, {
        subject: `${user.email} disabled accountability categories`,
        headline: `Categories Disabled: ${removedVices.join(", ")}`,
        detail: `${user.email} turned off the following accountability categories in Temperance: ${removedVices.join(
          ", "
        )}.`,
        severity: "high",
        mandatory: true,
      });
    }

    // Notify partner if AI review provider/tier/endpoint/fallback changed (prevents silent BYOK bypass)
    const aiChanges: string[] = [];
    if (aiTier !== existing.ai_tier) aiChanges.push(`AI tier: ${existing.ai_tier} → ${aiTier}`);
    if (byokProvider !== existing.byok_provider) aiChanges.push(`BYOK provider: ${existing.byok_provider} → ${byokProvider}`);
    if ((byokBaseUrl || "") !== (existing.byok_base_url || "")) {
      aiChanges.push(`Custom Base URL: ${existing.byok_base_url || "(none)"} → ${byokBaseUrl || "(none)"}`);
    }
    if ((byokModel || "") !== (existing.byok_model || "")) {
      aiChanges.push(`Model: ${existing.byok_model || "(default)"} → ${byokModel || "(default)"}`);
    }
    if (Boolean(managedFallback) !== existing.managed_fallback_enabled) {
      aiChanges.push(`Managed fallback: ${existing.managed_fallback_enabled ? "on" : "off"} → ${managedFallback ? "on" : "off"}`);
    }
    if (Boolean(enableGrounding) !== existing.enable_web_grounding) {
      aiChanges.push(`Web grounding: ${existing.enable_web_grounding ? "on" : "off"} → ${enableGrounding ? "on" : "off"}`);
    }
    if (body?.clear_byok_key === true && existing.byok_api_key) {
      aiChanges.push("BYOK API key was cleared");
    }
    if (aiChanges.length > 0) {
      const risky =
        aiTier === "byok" && (byokProvider === "custom" || Boolean(byokBaseUrl) || !managedFallback);
      await dispatchImmediatePartnerAlert(user.id, {
        subject: `${user.email} updated AI review provider settings`,
        headline: "AI Review Configuration Changed",
        detail: `${user.email} changed their Temperance AI review settings: ${aiChanges.join("; ")}.`,
        severity: risky ? "high" : "info",
        mandatory: true,
      });
    }

    // Notify partner if strictness changed (especially if lowered!)
    if (strictness !== existing.strictness_level) {
      const lowered = STRICTNESS_RANK[strictness] < STRICTNESS_RANK[existing.strictness_level];
      await dispatchImmediatePartnerAlert(user.id, {
        subject: lowered
          ? `${user.email} lowered daily review strictness`
          : `${user.email} updated daily review strictness`,
        headline: lowered
          ? `Strictness Lowered: ${existing.strictness_level} → ${strictness}`
          : `Strictness Changed: ${existing.strictness_level} → ${strictness}`,
        detail: `${user.email} changed their Temperance daily AI review strictness from "${existing.strictness_level}" to "${strictness}".`,
        severity: lowered ? "high" : "info",
        mandatory: lowered,
      });
    }

    return NextResponse.json({
      ok: true,
      strictness_level: strictness,
      ai_tier: aiTier,
    });
  } catch (err: any) {
    console.error("PUT /api/v2/policy error:", err);
    return NextResponse.json({ error: err?.message || "Failed" }, { status: 500 });
  }
}
