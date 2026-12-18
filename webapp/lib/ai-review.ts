/**
 * Temperance v2 — Dual-Tier Daily High-Reasoning AI Review & Onboarding Audit Engine.
 *
 * Design:
 *   1. Passive logging throughout the day (zero real-time AI calls).
 *   2. Once per day, compile all devices' logs into a concise chronological digest.
 *   3. Call a high-reasoning AI model ONCE per user per day:
 *        - Free / BYOK tier: user supplies their own Gemini, Anthropic, or OpenAI key.
 *        - Managed / Paid tier (and optional fallback): uses server AI_PROVIDER_KEY (Gemini).
 *      Gemini supports optional Google Search grounding so the model can look up
 *      unfamiliar websites, obscure magazines, movies, or apps on the fly.
 *   4. Output three distinct flag tiers:
 *        - high_confidence_flags  (strong evidence of explicit content / clear violation)
 *        - review_recommended     (gray area / potentially problematic — partner decides)
 *        - circumvention_notices  (possible legitimate use case, but could bypass logging)
 *   5. Partner feedback ("Reviewed & Teach AI") is injected into future prompts as
 *      approved_exception rules, alongside user/partner watch_out rules.
 */

import { queryAll, queryOne, execute } from "@/lib/db";
import { encrypt, decrypt } from "@/lib/crypto";
import { scrubPiiText, scrubPiiUrl, isSensitiveSnippetDomain, sanitizePersonalTerms } from "@/lib/pii";

// ── Types ────────────────────────────────────────────────────────────────────

export type StrictnessLevel = "strict" | "moderate" | "loose";
export type AiTier = "byok" | "managed";
export type ByokProvider =
  | "gemini"
  | "anthropic"
  | "openai"
  | "xai"
  | "deepseek"
  | "mistral"
  | "openrouter"
  | "groq"
  | "custom";

export interface ProviderModelOption {
  id: string;
  label: string;
}

export interface ProviderCatalogEntry {
  id: ByokProvider;
  label: string;
  defaultModel: string;
  baseUrl?: string;
  requiresBaseUrl?: boolean;
  supportsWebGrounding?: boolean;
  models: ProviderModelOption[];
}

export const BYOK_PROVIDERS: ProviderCatalogEntry[] = [
  {
    id: "gemini",
    label: "Google Gemini (Recommended)",
    defaultModel: process.env.AI_DAILY_REVIEW_MODEL || "gemini-4-hydrogen",
    supportsWebGrounding: true,
    models: [
      { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen (Recommended — fast frontier)" },
      { id: "gemini-4-neon", label: "Gemini 4 Neon (Deep reasoning)" },
      { id: "gemini-4-carbon", label: "Gemini 4 Carbon (Strongest frontier)" },
      { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (Fast workhorse)" },
      { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (Ultra-low-cost)" },
    ],
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    defaultModel: process.env.AI_ANTHROPIC_MODEL || "claude-sonnet-5-5",
    supportsWebGrounding: true,
    models: [
      { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (Recommended — balanced)" },
      { id: "claude-opus-5-5", label: "Claude Opus 5.5 (High reasoning)" },
      { id: "claude-fable-5-2", label: "Claude Fable 5.2 (Frontier reasoning)" },
      { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (Fast, low-cost)" },
    ],
  },
  {
    id: "openai",
    label: "OpenAI",
    defaultModel: process.env.AI_OPENAI_MODEL || "gpt-6.2-sol",
    baseUrl: "https://api.openai.com/v1",
    supportsWebGrounding: true,
    models: [
      { id: "gpt-6.2-sol", label: "GPT-6.2 Sol (Recommended — balanced reasoning)" },
      { id: "gpt-6.3-astra", label: "GPT-6.3 Astra (Flagship deep reasoning)" },
      { id: "gpt-6.1-terra", label: "GPT-6.1 Terra (Fast visual/reasoning)" },
      { id: "gpt-6-luna", label: "GPT-6 Luna (Fast, cost-efficient)" },
    ],
  },
  {
    id: "xai",
    label: "xAI (Grok)",
    defaultModel: "grok-4.7",
    baseUrl: "https://api.x.ai/v1",
    supportsWebGrounding: true,
    models: [
      { id: "grok-4.7", label: "Grok 4.7 (Recommended — latest flagship)" },
      { id: "grok-4.6", label: "Grok 4.6" },
      { id: "grok-4.3", label: "Grok 4.3 (1M context)" },
    ],
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    defaultModel: "deepseek-flash",
    baseUrl: "https://api.deepseek.com/v1",
    models: [
      { id: "deepseek-flash", label: "DeepSeek V4.1 Flash (Recommended — 1M context)" },
      { id: "deepseek-v4.1-flash-1214", label: "DeepSeek V4.1 Flash (1214 checkpoint)" },
      { id: "deepseek-v4-pro", label: "DeepSeek V4 Pro" },
    ],
  },
  {
    id: "mistral",
    label: "Mistral AI",
    defaultModel: "mistral-large-latest",
    baseUrl: "https://api.mistral.ai/v1",
    models: [
      { id: "mistral-large-latest", label: "Mistral Large 4 (Recommended — 1M context)" },
      { id: "mistral-small-latest", label: "Mistral Small 4 (Cost-efficient)" },
    ],
  },
  {
    id: "openrouter",
    label: "OpenRouter (Any Model, One Key)",
    defaultModel: "google/gemini-4-hydrogen",
    baseUrl: "https://openrouter.ai/api/v1",
    supportsWebGrounding: true,
    models: [
      { id: "google/gemini-4-hydrogen", label: "Google Gemini 4 Hydrogen" },
      { id: "anthropic/claude-sonnet-5-5", label: "Anthropic Claude Sonnet 5.5" },
      { id: "openai/gpt-6.2-sol", label: "OpenAI GPT-6.2 Sol" },
      { id: "x-ai/grok-4.7", label: "xAI Grok 4.7" },
      { id: "deepseek/deepseek-flash", label: "DeepSeek V4.1 Flash" },
      { id: "mistralai/mistral-large-latest", label: "Mistral Large 4" },
      { id: "meta-llama/llama-3.3-70b-instruct", label: "Meta Llama 3.3 70B Instruct" },
    ],
  },
  {
    id: "groq",
    label: "Groq (Ultra-Fast Inference)",
    defaultModel: "llama-3.3-70b-versatile",
    baseUrl: "https://api.groq.com/openai/v1",
    models: [
      { id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B Versatile (Recommended)" },
      { id: "llama-3.1-8b-instant", label: "Llama 3.1 8B Instant" },
    ],
  },
  {
    id: "custom",
    label: "Custom OpenAI-Compatible (Together / Fireworks / Public HTTPS Endpoint)",
    defaultModel: "",
    requiresBaseUrl: true,
    models: [],
  },
];

export const VALID_BYOK_PROVIDERS = new Set<string>(BYOK_PROVIDERS.map((p) => p.id));

export function getProviderEntry(id: string): ProviderCatalogEntry {
  return BYOK_PROVIDERS.find((p) => p.id === id) || BYOK_PROVIDERS[0];
}
export type ReportStatus =
  | "clean"
  | "review_recommended"
  | "integrity_notice"
  | "high_confidence"
  | "error";

export interface ActivityEventInput {
  id?: number;
  device_id: number;
  device_name: string;
  platform: string;
  timestamp: string;
  event_type:
    | "page_visit"
    | "search"
    | "app_session"
    | "ocr_snapshot"
    | "system_event"
    | "integrity_event";
  app_name?: string | null;
  domain?: string | null;
  title?: string | null;
  url?: string | null;
  snippet?: string | null;
  duration_sec?: number;
  metadata?: Record<string, any> | null;
}

export interface ContextRule {
  id: number;
  rule_type: "watch_out" | "approved_exception" | "general_context";
  title: string;
  instruction: string;
  created_by_role: string;
}

export type ViceCategory =
  | "adult"
  | "gambling"
  | "substances"
  | "piracy"
  | "compulsive_shopping"
  | "doomscrolling"
  | "violence_gore";

export interface ViceCategoryOption {
  id: ViceCategory;
  label: string;
  description: string;
  promptRule: string;
}

export const VICE_CATEGORIES: ViceCategoryOption[] = [
  {
    id: "adult",
    label: "Adult & Explicit Content",
    description: "Pornography, explicit nudity, erotica, and suggestive media (governed by your strictness tier).",
    promptRule: "Apply the active Strictness Level rubric above to all sexual, adult, or suggestive content.",
  },
  {
    id: "gambling",
    label: "Gambling & Sports Betting",
    description: "Sportsbooks, parlays, online casinos, poker, crypto betting, and odds-chasing spirals.",
    promptRule:
      "GAMBLING & SPORTS BETTING (ENABLED): Flag active use of sportsbooks (DraftKings, FanDuel, BetMGM, Stake, etc.), online casinos, poker/betting platforms, or parlay/odds-chasing sessions as high_confidence_flags (distinguish casual sports score checking or news articles about gambling regulation).",
  },
  {
    id: "substances",
    label: "Substances & Alcohol",
    description: "Online drug/dispensary sourcing, paraphernalia shopping, or impulsive alcohol/substance seeking.",
    promptRule:
      "SUBSTANCES & ALCOHOL (ENABLED): Flag attempts to purchase or source illicit drugs, darknet marketplaces, dispensary/paraphernalia shopping, or binge-drinking/substance-seeking behavior. Do NOT flag genuine addiction-recovery, medical, or sobriety support reading.",
  },
  {
    id: "piracy",
    label: "Piracy & Illegal Streaming",
    description: "Torrent sites, illegal movie/sports streaming mirrors, warez, and cracked software.",
    promptRule:
      "PIRACY & ILLEGAL STREAMING (ENABLED): Flag active use of torrent indexers, torrent clients, pirated streaming/sports-mirror sites, or cracked software/warez downloads.",
  },
  {
    id: "compulsive_shopping",
    label: "Compulsive Shopping & Speculation",
    description: "Late-night impulse shopping binges, auction/loot-box spending, or impulsive crypto/options gambling.",
    promptRule:
      "COMPULSIVE SHOPPING & SPECULATION (ENABLED): Watch for extended late-night shopping spirals, repeated checkout/cart binges across shopping/auction sites, or impulsive high-risk day-trading/memecoin/options-betting sessions. Routine daytime errands or normal bill-paying are fine; put ambiguous cases in review_recommended.",
  },
  {
    id: "doomscrolling",
    label: "Late-Night Doomscrolling & Social Binging",
    description: "Extended late-night social media, short-form video, or endless feed scrolling.",
    promptRule:
      "DOOMSCROLLING & SOCIAL BINGING (ENABLED): Watch for prolonged (>45 min) or late-night (after 11 PM) scrolling sessions on social feeds or short-form video platforms (TikTok, Instagram Reels, YouTube Shorts, Reddit, X). Flag clear binges in review_recommended (or high_confidence_flags if extreme/recurring).",
  },
  {
    id: "violence_gore",
    label: "Graphic Violence & Gore",
    description: "Shock sites, gratuitous gore, or disturbing violent media consumed as entertainment.",
    promptRule:
      "GRAPHIC VIOLENCE & GORE (ENABLED): Flag shock/gore sites, real-life violence clips, or gratuitous brutality consumed as entertainment. Do NOT flag legitimate journalism or historical documentaries.",
  },
];

export const VALID_VICE_CATEGORIES = new Set<string>(VICE_CATEGORIES.map((v) => v.id));

export interface AiUserSettings {
  user_id: number;
  strictness_level: StrictnessLevel;
  enabled_categories: ViceCategory[];
  ai_tier: AiTier;
  byok_provider: ByokProvider;
  byok_model: string | null;
  byok_base_url: string | null;
  byok_api_key: string | null; // decrypted in-memory only
  managed_fallback_enabled: boolean;
  enable_web_grounding: boolean;
  pii_scrubbing_enabled: boolean;
  personal_redaction_terms: string[];
  report_hour: number;
  timezone: string;
}

export interface HighConfidenceFlag {
  id: string;
  timestamp: string;
  device: string;
  title: string;
  category: string;
  summary: string;
  evidence: string[];
}

export interface ReviewRecommendedItem {
  id: string;
  timestamp: string;
  device: string;
  title: string;
  summary: string;
  context_notes: string;
  suggested_question: string;
}

export interface CircumventionNotice {
  id: string;
  timestamp: string;
  device: string;
  title: string;
  risk_level: "low" | "medium" | "high";
  legitimate_use_note: string;
  bypass_risk: string;
  recommendation: string;
}

export interface DeviceIntegritySummary {
  device: string;
  status: "healthy" | "gaps_detected" | "stopped_by_user" | "tamper_alert";
  note: string;
}

export interface DailyReportPayload {
  overall_status: ReportStatus;
  executive_summary: string;
  clean_highlights: string[];
  high_confidence_flags: HighConfidenceFlag[];
  review_recommended: ReviewRecommendedItem[];
  circumvention_notices: CircumventionNotice[];
  device_integrity_summary: DeviceIntegritySummary[];
  stats: {
    total_events: number;
    devices_active: number;
    report_date: string;
    chunks_reviewed?: number;
  };
}

export interface OnboardingAuditFinding {
  id: string;
  title: string;
  severity: "high" | "medium" | "low" | "good";
  category: string;
  detail: string;
  recommendation: string;
}

export interface OnboardingAuditPayload {
  overall_readiness: "strong" | "needs_attention" | "high_risk";
  summary: string;
  findings: OnboardingAuditFinding[];
}

// ── Default models (2026 lineup, overridable via env vars) ───────────────────

export const DEFAULT_GEMINI_MODEL =
  process.env.AI_DAILY_REVIEW_MODEL || "gemini-4-hydrogen";
export const FALLBACK_GEMINI_MODEL =
  process.env.AI_DAILY_REVIEW_FALLBACK_MODEL || "gemini-3.8-flash";
export const DEFAULT_ANTHROPIC_MODEL =
  process.env.AI_ANTHROPIC_MODEL || "claude-sonnet-5-5";
export const DEFAULT_OPENAI_MODEL =
  process.env.AI_OPENAI_MODEL || "gpt-6.2-sol";

// ── Strictness Rubrics ───────────────────────────────────────────────────────

export const STRICTNESS_DESCRIPTIONS: Record<
  StrictnessLevel,
  { label: string; tagline: string; allows: string; flags: string }
> = {
  strict: {
    label: "Strict",
    tagline: "Very protective — flags almost all sexual/adult subject matter and mature media",
    allows:
      "Genuine non-sexual medical or intimate hygiene lookups, accidental brief misclicks immediately closed, and clean everyday work/media.",
    flags:
      "Nearly all discussion of sexual topics, suggestive imagery/media, mature/R-rated sexual films or shows, crude/explicit themes, and all explicit content.",
  },
  moderate: {
    label: "Moderate",
    tagline: "Balanced & contextual — allows legitimate adult news/education, flags explicit or suggestive intent",
    allows:
      "Intimate hygiene/medical lookups, legitimate news or criminal reports involving adult subject matter, educational/historical articles, and movies/shows with mild innuendo.",
    flags:
      "All explicit nudity, pornography, erotica, sexually explicit movie scenes, intentional suggestive/titillating browsing, and late-night rabbit holes.",
  },
  loose: {
    label: "Loose",
    tagline: "Focused strictly on explicit nudity, pornography, and erotica",
    allows:
      "General mature articles, news, movies/TV without explicit pornography, medical/educational topics, and mainstream social browsing.",
    flags:
      "Explicit pornography, explicit nudity, erotica, adult creator/cam platforms, and clear explicit media consumption.",
  },
};

const STRICTNESS_RUBRICS: Record<StrictnessLevel, string> = {
  strict: `STRICTNESS LEVEL: STRICT
- Flag almost any discussion, reading, or media involving sexual topics, suggestive content, or mature/sexualized entertainment.
- Movies, TV shows, anime, books, and videos: be very strict — flag titles known for strong sexual content, nudity, frequent innuendo, or sensual/mature themes (keep roughly G/PG).
- IMPORTANT NUANCE — DO NOT falsely flag clearly benign, non-sexual utility:
  * Clinical medical or intimate personal hygiene lookups (e.g., searching a health symptom or hygiene product on a medical/pharmacy site and moving on).
  * Accidental brief visits (a few seconds) that the user immediately navigated away from without further searching.
- Use "high_confidence_flags" for explicit content or clearly intentional sexual/erotic consumption, and "review_recommended" for borderline mature movies, discussions, or questionable sites.`,

  moderate: `STRICTNESS LEVEL: MODERATE
- Explicit nudity, pornography, erotica, cam/adult sites, and sexually explicit scenes or media are ALWAYS flagged (high_confidence_flags).
- Intentional seeking of titillation, suggestive rabbit holes, or sexually suggestive browsing patterns should be flagged (high_confidence_flags or review_recommended depending on certainty).
- IMPORTANT NUANCE — ALLOW legitimate contextual adult subject matter without flagging (unless it spirals into titillation):
  * Genuine medical, clinical, or intimate hygiene lookups.
  * Legitimate news, journalism, or criminal/court reports that happen to involve adult subject matter.
  * Movies or TV shows that may contain mild innuendo or mature non-explicit themes (BUT flag titles known for explicit nudity or graphic sexual scenes).
- When something is genuinely ambiguous (e.g., an unfamiliar site or a movie with questionable reputation), place it in "review_recommended" rather than "high_confidence_flags".`,

  loose: `STRICTNESS LEVEL: LOOSE
- Focus primarily on clear explicit pornography, explicit nudity, erotica, adult cam/creator platforms, and sexually explicit media/text consumption.
- Do NOT flag mainstream news, criminal reports, medical/hygiene lookups, general mature discussions, or mainstream movies/shows unless the user is specifically seeking explicit nudity or pornographic content.
- Still ALWAYS report potential circumvention attempts in "circumvention_notices" regardless of strictness level.`,
};

// ── Settings & Rules DB Helpers ──────────────────────────────────────────────

export async function getAiUserSettings(userId: number): Promise<AiUserSettings> {
  const row = await queryOne(
    "SELECT * FROM ai_user_settings WHERE user_id = ?",
    [userId]
  );

  if (!row) {
    return {
      user_id: userId,
      strictness_level: "moderate",
      enabled_categories: ["adult"],
      ai_tier: "managed",
      byok_provider: "gemini",
      byok_model: null,
      byok_base_url: null,
      byok_api_key: null,
      managed_fallback_enabled: false,
      enable_web_grounding: true,
      pii_scrubbing_enabled: true,
      personal_redaction_terms: [],
      report_hour: 22,
      timezone: "America/New_York",
    };
  }

  const level = String(row.strictness_level || "moderate");
  const tier = String(row.ai_tier || "managed");
  const provider = String(row.byok_provider || "gemini");
  const rawKey = row.byok_api_key ? decrypt(String(row.byok_api_key)) : null;

  let personalTerms: string[] = [];
  try {
    const rawTerms = row.personal_redaction_terms ? String(row.personal_redaction_terms) : "[]";
    const decTerms = rawTerms.startsWith("[") ? rawTerms : decrypt(rawTerms);
    personalTerms = sanitizePersonalTerms(JSON.parse(decTerms || "[]"));
  } catch {
    personalTerms = [];
  }

  let enabledCategories: ViceCategory[] = ["adult"];
  try {
    const parsedCats = JSON.parse(String(row.enabled_categories || '["adult"]'));
    if (Array.isArray(parsedCats)) {
      const cleaned = parsedCats.filter((c) => VALID_VICE_CATEGORIES.has(String(c))) as ViceCategory[];
      if (cleaned.length > 0) enabledCategories = cleaned;
    }
  } catch {
    enabledCategories = ["adult"];
  }

  return {
    user_id: userId,
    strictness_level: (["strict", "moderate", "loose"].includes(level)
      ? level
      : "moderate") as StrictnessLevel,
    enabled_categories: enabledCategories,
    ai_tier: (tier === "byok" ? "byok" : "managed") as AiTier,
    byok_provider: (VALID_BYOK_PROVIDERS.has(provider)
      ? provider
      : "gemini") as ByokProvider,
    byok_model: row.byok_model ? String(row.byok_model) : null,
    byok_base_url: row.byok_base_url ? String(row.byok_base_url) : null,
    byok_api_key: rawKey || null,
    managed_fallback_enabled: Number(row.managed_fallback_enabled || 0) === 1,
    enable_web_grounding: Number(row.enable_web_grounding ?? 1) === 1,
    pii_scrubbing_enabled: Number(row.pii_scrubbing_enabled ?? 1) === 1,
    personal_redaction_terms: personalTerms,
    report_hour: Number(row.report_hour ?? 22),
    timezone: String(row.timezone || "America/New_York"),
  };
}

export async function getActiveContextRules(userId: number): Promise<ContextRule[]> {
  const rows = await queryAll(
    `SELECT id, rule_type, title, instruction, created_by_role
     FROM ai_context_rules
     WHERE user_id = ? AND active = 1
     ORDER BY rule_type, id`,
    [userId]
  );

  return rows.map((r) => ({
    id: Number(r.id),
    rule_type: String(r.rule_type) as ContextRule["rule_type"],
    title: decrypt(String(r.title || "")),
    instruction: decrypt(String(r.instruction || "")),
    created_by_role: String(r.created_by_role || "user"),
  }));
}

// ── Digest Compiler & Chronological Chunker (Pure, Testable) ─────────────────

export const MAX_DIGEST_CHARS = 150_000;
const MAX_DIGEST_CHUNKS = 12;
const MAX_AUTO_SPLIT_DEPTH = 3;
const CHUNK_CONCURRENCY = 5;

export interface DeviceStatusSnapshot {
  id: number;
  name: string;
  platform: string;
  logging_status: string;
  logging_stopped_at: string | null;
  last_seen: string | null;
}

export interface DigestChunk {
  index: number; // 1-based
  total: number;
  timeRange: string;
  events: ActivityEventInput[];
  digestText: string;
}

function formatEventTimeRange(reportDate: string, events: ActivityEventInput[]): string {
  if (events.length === 0) return "";
  const fmt = (ts: string) => {
    const d = ts.slice(0, 10);
    const t = ts.slice(11, 16);
    if (!t) return ts;
    return d && d !== reportDate ? `${d} ${t}` : t;
  };
  const first = fmt(events[0].timestamp);
  const last = fmt(events[events.length - 1].timestamp);
  return first === last ? first : `${first}–${last}`;
}

interface DigestChunkMeta {
  index: number;
  total: number;
  totalDayEvents: number;
  totalEventsByDevice?: Map<number, number>;
}

/**
 * Renders a single digest (either the whole day or one chronological part of a large day)
 * WITHOUT ever truncating any events.
 */
export function getLocalDateString(tz: string, date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
    return `${get("year")}-${get("month")}-${get("day")}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function getTimeZoneOffsetMs(tz: string, instant: Date): number {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(instant);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
    const localAsUtc = Date.UTC(
      get("year"),
      get("month") - 1,
      get("day"),
      get("hour") % 24,
      get("minute"),
      get("second")
    );
    return localAsUtc - instant.getTime();
  } catch {
    return 0;
  }
}

/**
 * Returns the exact UTC [windowStart, windowEnd] ISO timestamps covering local
 * calendar day `dateStr` ("YYYY-MM-DD") in `timezone` (handling DST cleanly).
 */
export function computeLocalDayWindowUtc(
  dateStr: string,
  timezone: string
): { windowStart: string; windowEnd: string } {
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) {
    return {
      windowStart: `${dateStr}T00:00:00.000Z`,
      windowEnd: `${dateStr}T23:59:59.999Z`,
    };
  }
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);

  const approxStart = new Date(Date.UTC(y, mo, d, 0, 0, 0, 0));
  const offStart1 = getTimeZoneOffsetMs(timezone, approxStart);
  const startInst = new Date(approxStart.getTime() - offStart1);
  const offStart2 = getTimeZoneOffsetMs(timezone, startInst);
  const exactStart = new Date(approxStart.getTime() - offStart2);

  // Compute next local midnight cleanly at .000ms (avoiding Intl sub-second truncation),
  // then subtract 1ms for the exact inclusive end of the local calendar day.
  const approxNextStart = new Date(Date.UTC(y, mo, d + 1, 0, 0, 0, 0));
  const offNext1 = getTimeZoneOffsetMs(timezone, approxNextStart);
  const nextInst = new Date(approxNextStart.getTime() - offNext1);
  const offNext2 = getTimeZoneOffsetMs(timezone, nextInst);
  const exactEnd = new Date(approxNextStart.getTime() - offNext2 - 1);

  return {
    windowStart: exactStart.toISOString(),
    windowEnd: exactEnd.toISOString(),
  };
}

export function validateSafeExternalBaseUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") {
      return "Custom Base URL must start with https:// or http://";
    }
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (
      !host ||
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "0.0.0.0" ||
      host === "::" ||
      host === "::1" ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./.test(host) ||
      /^(fc|fd|fe8|fe9|fea|feb)/i.test(host)
    ) {
      return "Custom Base URL cannot point to localhost or private/internal network addresses.";
    }
    return null;
  } catch {
    return "Invalid Custom Base URL format.";
  }
}

function hoursSinceLastSeen(reportDate: string, lastSeen: string | null): number | null {
  if (!lastSeen) return null;
  const lastMs = Date.parse(lastSeen);
  if (!Number.isFinite(lastMs)) return null;
  // Compare against the end of reportDate (or now, whichever is earlier/closest)
  const reportEndMs = Date.parse(`${reportDate}T23:59:59.999Z`);
  const refMs = Number.isFinite(reportEndMs) ? Math.min(Date.now(), reportEndMs) : Date.now();
  return Math.max(0, (refMs - lastMs) / (1000 * 60 * 60));
}

function renderDigestFromSortedEvents(
  reportDate: string,
  devices: DeviceStatusSnapshot[],
  sorted: ActivityEventInput[],
  chunkMeta?: DigestChunkMeta
): string {
  const isMultiPart = Boolean(chunkMeta && chunkMeta.total > 1);
  const timeRange = formatEventTimeRange(reportDate, sorted);

  const lines: string[] = [];
  if (isMultiPart && chunkMeta) {
    lines.push(
      `# Daily Activity Log — ${reportDate} (Part ${chunkMeta.index} of ${chunkMeta.total}${
        timeRange ? `: ${timeRange}` : ""
      })`
    );
    lines.push("");
    lines.push(
      `> Multi-Part Review: Today's activity log was large and has been split chronologically into ${chunkMeta.total} parts so nothing is truncated. This is Part ${chunkMeta.index} of ${chunkMeta.total} (${sorted.length} of ${chunkMeta.totalDayEvents} total events${
        timeRange ? `, covering ${timeRange}` : ""
      }). Review every event in this part thoroughly — all parts will be merged into one complete daily report. Write findings naturally without referring to "Part ${chunkMeta.index}" or assuming the rest of the day was clean.`
    );
    lines.push("");
  } else {
    lines.push(`# Daily Activity Log — ${reportDate}`);
    lines.push("");
  }

  const delayedCount = sorted.filter((e) => e.timestamp.slice(0, 10) < reportDate).length;
  if (delayedCount > 0) {
    lines.push(
      `> Note: ${delayedCount} event(s) in this log occurred on an earlier date while a device was offline (Wi-Fi/network off) and just synced. Review them in chronological context alongside today's activity.`
    );
    lines.push("");
  }

  // 1. Device status summary
  lines.push("## Connected Devices & Integrity Status");
  if (devices.length === 0) {
    lines.push("- No devices linked yet.");
  } else {
    for (const d of devices) {
      const partCount = sorted.filter((e) => e.device_id === d.id).length;
      const totalCount = chunkMeta?.totalEventsByDevice?.get(d.id);
      const effectiveDayCount = isMultiPart && totalCount !== undefined ? totalCount : partCount;
      const countText =
        isMultiPart && totalCount !== undefined
          ? `events_in_part=${partCount}, events_total_day=${totalCount}`
          : `events_logged=${partCount}`;
      const statusNote =
        d.logging_status === "stopped_by_user"
          ? `STOPPED BY USER at ${d.logging_stopped_at || "unknown"}`
          : d.logging_status;
      const staleHrs = hoursSinceLastSeen(reportDate, d.last_seen);
      let silenceWarning = "";
      if (d.logging_status === "active" && effectiveDayCount === 0) {
        if (staleHrs === null) {
          silenceWarning = " [WARNING: NEVER SYNCED — logger daemon may not be running or installed]";
        } else if (staleHrs >= 36) {
          silenceWarning = ` [WARNING: SILENT / NO HEARTBEAT FOR ~${Math.round(staleHrs)}h — daemon may be stopped, uninstalled, or device powered off]`;
        }
      }
      lines.push(
        `- ${d.name} (${d.platform}): status=${statusNote}, ${countText}, last_seen=${d.last_seen || "never"}${silenceWarning}`
      );
    }
  }
  lines.push("");

  // 2. Integrity & System events (always preserved verbatim, never compressed)
  const integrityEvents = sorted.filter(
    (e) => e.event_type === "integrity_event" || e.event_type === "system_event"
  );
  if (integrityEvents.length > 0) {
    lines.push("## System & Integrity Events (Always Review Carefully)");
    for (const e of integrityEvents) {
      const evDate = e.timestamp.slice(0, 10);
      const t = evDate !== reportDate ? `${evDate} ${e.timestamp.slice(11, 19)}` : e.timestamp.slice(11, 19);
      const detail = [e.app_name, e.title, e.snippet].filter(Boolean).join(" | ");
      lines.push(`- [${t}] (${e.device_name}) [${e.event_type}] ${detail.slice(0, 320)}`);
    }
    lines.push("");
  }

  // 3. Searches (always preserved verbatim)
  const searches = sorted.filter((e) => e.event_type === "search");
  if (searches.length > 0) {
    lines.push("## Search Queries");
    for (const e of searches) {
      const evDate = e.timestamp.slice(0, 10);
      const t = evDate !== reportDate ? `${evDate} ${e.timestamp.slice(11, 19)}` : e.timestamp.slice(11, 19);
      const q = e.title || e.snippet || e.url || "(empty)";
      const eng = e.domain || e.app_name || "search";
      lines.push(`- [${t}] (${e.device_name}) [${eng}] "${q.slice(0, 240)}"`);
    }
    lines.push("");
  }

  // 4. Chronological timeline of browsing, app sessions, and mobile OCR captures
  // Coalesce consecutive identical (device, app_name, domain, title) entries to save tokens.
  const activity = sorted.filter(
    (e) =>
      e.event_type === "page_visit" ||
      e.event_type === "app_session" ||
      e.event_type === "ocr_snapshot"
  );

  lines.push("## Chronological Browsing, App & Screen-Text Timeline");
  if (activity.length === 0) {
    lines.push("- No browsing, app, or screen-text events recorded.");
  } else {
    interface CoalescedEntry {
      start: string;
      end: string;
      device: string;
      event_type: string;
      app: string;
      domain: string;
      title: string;
      url: string;
      snippet: string;
      totalSec: number;
      count: number;
    }

    const coalesced: CoalescedEntry[] = [];
    for (const e of activity) {
      const keyApp = e.app_name || "";
      const keyDomain = e.domain || "";
      const keyTitle = (e.title || "").slice(0, 140);
      const prev = coalesced[coalesced.length - 1];

      if (
        prev &&
        prev.device === e.device_name &&
        prev.event_type === e.event_type &&
        prev.app === keyApp &&
        prev.domain === keyDomain &&
        prev.title === keyTitle
      ) {
        prev.end = e.timestamp;
        prev.totalSec += e.duration_sec || 0;
        prev.count += 1;
        if (!prev.snippet && e.snippet) {
          prev.snippet = e.snippet.slice(0, 260);
        }
      } else {
        coalesced.push({
          start: e.timestamp,
          end: e.timestamp,
          device: e.device_name,
          event_type: e.event_type,
          app: keyApp,
          domain: keyDomain,
          title: keyTitle,
          url: (e.url || "").slice(0, 220),
          snippet: (e.snippet || "").slice(0, 260),
          totalSec: e.duration_sec || 0,
          count: 1,
        });
      }
    }

    for (const c of coalesced) {
      const evDate = c.start.slice(0, 10);
      const t = evDate !== reportDate ? `${evDate} ${c.start.slice(11, 19)}` : c.start.slice(11, 19);
      const dur = c.totalSec > 0 ? ` (${formatDuration(c.totalSec)})` : "";
      const rep = c.count > 1 ? ` x${c.count}` : "";
      const src = c.domain || c.app || "unknown";
      const tag = c.event_type === "ocr_snapshot" ? "[OCR] " : "";
      let line = `- [${t}] (${c.device}) ${tag}${src}`;
      if (c.title) line += ` — "${c.title}"`;
      line += `${dur}${rep}`;
      if (c.url && c.url !== c.domain) line += ` | url=${c.url}`;
      if (c.snippet) line += ` | excerpt="${c.snippet.replace(/\s+/g, " ")}"`;
      lines.push(line);
    }
  }

  return lines.join("\n");
}

/**
 * Estimates each sorted event's rendered character weight (accounting for activity coalescing)
 * so we can split large days into evenly balanced chronological chunks.
 */
function estimateEventWeights(sorted: ActivityEventInput[]): number[] {
  const weights: number[] = new Array(sorted.length).fill(0);
  let prevActKey = "";
  let prevActHadSnippet = false;

  for (let i = 0; i < sorted.length; i++) {
    const e = sorted[i];
    if (e.event_type === "integrity_event" || e.event_type === "system_event") {
      const detailLen = Math.min(
        320,
        [e.app_name, e.title, e.snippet].filter(Boolean).join(" | ").length
      );
      weights[i] = 45 + (e.device_name?.length || 0) + e.event_type.length + detailLen;
    } else if (e.event_type === "search") {
      const qLen = Math.min(240, (e.title || e.snippet || e.url || "(empty)").length);
      const engLen = (e.domain || e.app_name || "search").length;
      weights[i] = 38 + (e.device_name?.length || 0) + engLen + qLen;
    } else {
      const key = `${e.device_name}|${e.event_type}|${e.app_name || ""}|${e.domain || ""}|${(
        e.title || ""
      ).slice(0, 140)}`;
      if (key === prevActKey) {
        if (!prevActHadSnippet && e.snippet) {
          weights[i] = 14 + Math.min(260, e.snippet.length);
          prevActHadSnippet = true;
        } else {
          weights[i] = 2; // tiny delta for " xN"
        }
      } else {
        const srcLen = (e.domain || e.app_name || "unknown").length;
        const titleLen = Math.min(140, (e.title || "").length);
        const urlLen =
          e.url && e.url !== e.domain ? 8 + Math.min(220, e.url.length) : 0;
        const snipLen = e.snippet ? 14 + Math.min(260, e.snippet.length) : 0;
        weights[i] = 48 + (e.device_name?.length || 0) + srcLen + titleLen + urlLen + snipLen;
        prevActKey = key;
        prevActHadSnippet = Boolean(e.snippet);
      }
    }
  }
  return weights;
}

/**
 * Picks the cleanest split index within [minIdx, maxIdx] (1 <= minIdx <= maxIdx < events.length)
 * preferring the largest timestamp gap between consecutive events so sessions stay intact.
 */
function pickNaturalSplitIndex(
  events: ActivityEventInput[],
  minIdx: number,
  maxIdx: number,
  preferredIdx: number
): number {
  const lo = Math.max(1, Math.min(minIdx, events.length - 1));
  const hi = Math.max(lo, Math.min(maxIdx, events.length - 1));
  let bestIdx = Math.max(lo, Math.min(preferredIdx, hi));
  let bestGap = -1;

  for (let i = lo; i <= hi; i++) {
    const tPrev = Date.parse(events[i - 1].timestamp);
    const tCur = Date.parse(events[i].timestamp);
    const gap = Number.isFinite(tPrev) && Number.isFinite(tCur) ? Math.max(0, tCur - tPrev) : 0;
    if (gap > bestGap) {
      bestGap = gap;
      bestIdx = i;
    } else if (gap === bestGap && Math.abs(i - preferredIdx) < Math.abs(bestIdx - preferredIdx)) {
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Splits a single array of chronologically sorted events into two balanced halves
 * near a natural time gap. Used both for exact-fit chunk refinement and runtime auto-bisection.
 */
export function splitEventsInHalf(
  sortedEvents: ActivityEventInput[]
): [ActivityEventInput[], ActivityEventInput[]] {
  if (sortedEvents.length <= 1) {
    return [sortedEvents, []];
  }
  const weights = estimateEventWeights(sortedEvents);
  const total = weights.reduce((a, b) => a + b, 0);
  const half = total / 2;

  let acc = 0;
  let midIdx = Math.floor(sortedEvents.length / 2);
  let loIdx = Math.max(1, Math.floor(sortedEvents.length * 0.35));
  let hiIdx = Math.min(sortedEvents.length - 1, Math.ceil(sortedEvents.length * 0.65));

  for (let i = 0; i < sortedEvents.length; i++) {
    acc += weights[i];
    if (acc >= total * 0.35 && loIdx === Math.max(1, Math.floor(sortedEvents.length * 0.35))) {
      loIdx = Math.max(1, i);
    }
    if (acc >= half) {
      midIdx = Math.max(1, Math.min(sortedEvents.length - 1, i));
      break;
    }
  }
  acc = 0;
  for (let i = 0; i < sortedEvents.length; i++) {
    acc += weights[i];
    if (acc >= total * 0.65) {
      hiIdx = Math.max(loIdx, Math.min(sortedEvents.length - 1, i));
      break;
    }
  }

  const splitAt = pickNaturalSplitIndex(sortedEvents, loIdx, hiIdx, midIdx);
  return [sortedEvents.slice(0, splitAt), sortedEvents.slice(splitAt)];
}

/**
 * Compiles raw daily events across all user devices into 1 or more chronological digest
 * chunks so every single event is reviewed without truncation.
 */
export function compileDailyDigestChunks(
  reportDate: string,
  devices: DeviceStatusSnapshot[],
  events: ActivityEventInput[],
  maxChunkChars: number = MAX_DIGEST_CHARS
): { chunks: DigestChunk[]; stats: { total_events: number; devices_active: number } } {
  const sorted = [...events].sort((a, b) =>
    a.timestamp.localeCompare(b.timestamp)
  );
  const activeDeviceIds = new Set(sorted.map((e) => e.device_id));
  const stats = {
    total_events: sorted.length,
    devices_active: activeDeviceIds.size,
  };

  // Fast path: everything fits in one prompt
  const singleText = renderDigestFromSortedEvents(reportDate, devices, sorted);
  if (singleText.length <= maxChunkChars || sorted.length <= 1) {
    return {
      chunks: [
        {
          index: 1,
          total: 1,
          timeRange: formatEventTimeRange(reportDate, sorted),
          events: sorted,
          digestText: singleText,
        },
      ],
      stats,
    };
  }

  // Multi-part path: split chronologically into balanced chunks that each fit within maxChunkChars
  const totalEventsByDevice = new Map<number, number>();
  for (const e of sorted) {
    totalEventsByDevice.set(e.device_id, (totalEventsByDevice.get(e.device_id) || 0) + 1);
  }

  const headerOverhead =
    renderDigestFromSortedEvents(reportDate, devices, [], {
      index: 1,
      total: 2,
      totalDayEvents: sorted.length,
      totalEventsByDevice,
    }).length + 450;
  const bodyBudget = Math.max(4_000, maxChunkChars - headerOverhead);

  const weights = estimateEventWeights(sorted);
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const targetChunkCount = Math.min(
    MAX_DIGEST_CHUNKS,
    Math.max(2, Math.ceil(totalWeight / (bodyBudget * 0.9)))
  );
  const targetWeight = Math.ceil(totalWeight / targetChunkCount);

  const buckets: ActivityEventInput[][] = [];
  let cursor = 0;

  for (let c = 0; c < targetChunkCount; c++) {
    const remainingChunks = targetChunkCount - c;
    if (remainingChunks === 1) {
      buckets.push(sorted.slice(cursor));
      break;
    }

    const maxEndExclusive = sorted.length - (remainingChunks - 1);
    let acc = 0;
    let minSplit = cursor + 1;
    let prefSplit = cursor + 1;
    let maxSplit = maxEndExclusive;
    let foundMin = false;
    let foundPref = false;

    for (let i = cursor; i < maxEndExclusive; i++) {
      acc += weights[i];
      if (!foundMin && acc >= targetWeight * 0.8) {
        minSplit = Math.max(cursor + 1, i + 1);
        foundMin = true;
      }
      if (!foundPref && acc >= targetWeight) {
        prefSplit = Math.max(cursor + 1, i + 1);
        foundPref = true;
      }
      if (acc >= bodyBudget * 0.95) {
        maxSplit = Math.max(cursor + 1, i);
        break;
      }
    }

    if (!foundMin) minSplit = Math.min(maxSplit, maxEndExclusive);
    if (!foundPref) prefSplit = Math.min(maxSplit, maxEndExclusive);
    if (minSplit > maxSplit) minSplit = maxSplit;

    const splitAt = pickNaturalSplitIndex(sorted, minSplit, maxSplit, prefSplit);
    buckets.push(sorted.slice(cursor, splitAt));
    cursor = splitAt;
  }

  // Exactness pass: if any rendered bucket still exceeds maxChunkChars, bisect it
  let refined = true;
  while (refined && buckets.length < MAX_DIGEST_CHUNKS) {
    refined = false;
    for (let i = 0; i < buckets.length; i++) {
      if (buckets[i].length <= 1) continue;
      const rendered = renderDigestFromSortedEvents(reportDate, devices, buckets[i], {
        index: i + 1,
        total: buckets.length,
        totalDayEvents: sorted.length,
        totalEventsByDevice,
      });
      if (rendered.length > maxChunkChars) {
        const [left, right] = splitEventsInHalf(buckets[i]);
        if (left.length > 0 && right.length > 0) {
          buckets.splice(i, 1, left, right);
          refined = true;
          break;
        }
      }
    }
  }

  const nonEmptyBuckets = buckets.filter((b) => b.length > 0);
  const total = nonEmptyBuckets.length;
  const chunks: DigestChunk[] = nonEmptyBuckets.map((bucket, idx) => ({
    index: idx + 1,
    total,
    timeRange: formatEventTimeRange(reportDate, bucket),
    events: bucket,
    digestText: renderDigestFromSortedEvents(reportDate, devices, bucket, {
      index: idx + 1,
      total,
      totalDayEvents: sorted.length,
      totalEventsByDevice,
    }),
  }));

  return { chunks, stats };
}

/**
 * Compiles raw daily events across all user devices into a compact, readable
 * chronological digest. For multi-part AI reviews without truncation, prefer
 * `compileDailyDigestChunks` / `reviewDailyActivity`.
 */
export function compileDailyDigest(
  reportDate: string,
  devices: DeviceStatusSnapshot[],
  events: ActivityEventInput[]
): { digestText: string; stats: { total_events: number; devices_active: number } } {
  const { chunks, stats } = compileDailyDigestChunks(reportDate, devices, events);
  return {
    digestText:
      chunks.length === 1
        ? chunks[0].digestText
        : chunks.map((c) => c.digestText).join("\n\n---\n\n"),
    stats,
  };
}

function formatDuration(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.round(sec / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
}

// ── System Prompt Builder (Pure, Testable) ───────────────────────────────────

export interface AppExemptionItem {
  app_identifier: string;
  display_name: string;
  platform: string;
  reason: string;
}

export function buildDailyReviewSystemPrompt(
  strictness: StrictnessLevel,
  rules: ContextRule[],
  enabledCategories: ViceCategory[] = ["adult"],
  exemptApps: AppExemptionItem[] = []
): string {
  const watchOuts = rules.filter((r) => r.rule_type === "watch_out");
  const approvedExceptions = rules.filter(
    (r) => r.rule_type === "approved_exception"
  );
  const generalContext = rules.filter((r) => r.rule_type === "general_context");

  const activeVices = VICE_CATEGORIES.filter((v) =>
    enabledCategories.includes(v.id)
  );
  const extraVices = activeVices.filter((v) => v.id !== "adult");

  const sections: string[] = [
    `You are the daily accountability reviewer for Temperance, an honest, nuanced digital accountability system shared transparently between a user and their accountability partner.`,
    ``,
    `YOUR ROLE:`,
    `Review the entire day's activity log across all of the user's devices in context — looking at sequences, dwell times, searches, titles, domains, apps, mobile OCR text, and system integrity events — and produce a calm, accurate, non-preachy daily report.`,
    `If you encounter an unfamiliar website, obscure magazine, app, movie, or media title that looks unusual or potentially restricted, use your knowledge (and web search tools if available) to determine what it actually is before judging.`,
    ``,
    enabledCategories.includes("adult")
      ? STRICTNESS_RUBRICS[strictness]
      : `ADULT CONTENT FILTER: Disabled by user — focus on the enabled accountability categories, custom watch-outs, and circumvention checks below.`,
  ];

  if (extraVices.length > 0) {
    sections.push(
      ``,
      `ADDITIONAL ENABLED ACCOUNTABILITY CATEGORIES:`,
      ...extraVices.map((v) => `- ${v.promptRule}`)
    );
  }

  if (watchOuts.length > 0) {
    sections.push(
      ``,
      `CUSTOM WATCH-OUTS (Personal struggle areas to actively monitor):`,
      ...watchOuts.map((r) => `- ${r.title}: ${r.instruction}`)
    );
  }

  if (approvedExceptions.length > 0) {
    sections.push(
      ``,
      `PARTNER-APPROVED EXCEPTIONS (Already reviewed by the partner with the user):`,
      `Do NOT re-flag routine usage matching these verified exceptions, UNLESS the log shows the user clearly abusing them for explicit content or circumvention beyond the approved scope:`,
      ...approvedExceptions.map((r) => `- ${r.title}: ${r.instruction}`)
    );
  }

  if (generalContext.length > 0) {
    sections.push(
      ``,
      `GENERAL USER CONTEXT:`,
      ...generalContext.map((r) => `- ${r.title}: ${r.instruction}`)
    );
  }

  if (exemptApps.length > 0) {
    sections.push(
      ``,
      `ACTIVE APP EXEMPTIONS (Content/OCR skipped by user — partner was alerted when added):`,
      `Respect routine exemptions for private/work/banking/password-manager apps, but if an exempted app is a web browser, VM, or VPN/privacy tool without a matching partner-approved exception above, note it calmly in circumvention_notices so the partner can confirm it is intended:`,
      ...exemptApps.map(
        (e) =>
          `- ${e.display_name} (${e.app_identifier}, platform: ${e.platform})${e.reason ? ` — reason: ${e.reason}` : ""}`
      )
    );
  }

  sections.push(
    ``,
    `USER INTENT & REMEDIATION / CLEANUP ACTIONS (CRITICAL NUANCE):`,
    `- Always consider WHAT the user is doing with sensitive content or services, not merely that a sensitive name/domain appeared.`,
    `- People recovering from past habits sometimes delete old explicit files/photos/bookmarks, empty downloads, unfollow suggestive accounts, block sites, or log into a magazine/adult/gambling service specifically to CANCEL a subscription, UNSUBSCRIBE, or DELETE an account.`,
    `- Look for behavioral cues: short focused visits, URLs/titles/text mentioning billing, cancel, unsubscribe, settings, delete/remove, account closure, or file deletion followed by leaving without browsing media. Do NOT flag genuine cleanup, deletion, or cancellation actions as relapses (place nothing in high_confidence_flags; only use review_recommended if the log shows ambiguous or prolonged consumption alongside the visit).`,
    ``,
    `DWELL TIME & ENGAGEMENT VS. PASSIVE SCROLL-PAST:`,
    `- Weigh dwell time (duration), clicks, searches, and repeat visits heavily — especially on algorithmic social feeds (Facebook, Instagram, Reddit, X/Twitter, TikTok, YouTube home feeds).`,
    `- A brief 1–5 second snippet or title captured while scrolling past an algorithmic feed without clicking, searching, or lingering is incidental exposure — do NOT flag passive scroll-past.`,
    `- Conversely, clicking into a suggestive/explicit post or profile, searching for it, returning to it repeatedly, or lingering/dwelling on a specific suggestive item for an extended period (e.g., 15–30+ seconds or repeated consecutive snapshots on the same item) indicates intentional engagement and should be evaluated under the active strictness tier.`,
    ``,
    `PRIVACY & BREVITY FOR CLEAN / NON-PROBLEMATIC ACTIVITY (CRITICAL):`,
    `- Accountability is NOT a personal diary or play-by-play surveillance of ordinary life. Protect the user's day-to-day privacy whenever activity is benign.`,
    `- When there are NO problematic searches, flagged content, borderline review items, or circumvention/integrity issues ("overall_status": "clean"):`,
    `  * Keep "executive_summary" to 1–2 short, very broad sentences confirming a clean day (e.g., "Normal everyday device usage with no concerning searches, content, or integrity issues detected today.").`,
    `  * Do NOT describe in depth what the user did that day or turn the report into a personal story. Do NOT list specific benign websites, search queries, YouTube videos, articles, apps, games, work projects, errands, medical/hygiene lookups, conversations, or time-of-day routines.`,
    `  * Leave "clean_highlights" empty ([]) or include at most 1 ultra-broad, non-specific observation (e.g., "All linked devices reported normally with no flagged activity.").`,
    `- Even when there ARE items the partner needs to know about (flags, review items, or circumvention notices):`,
    `  * Keep details focused strictly on the concerning, borderline, or integrity-related items and directly relevant surrounding context. Do NOT narrate unrelated benign personal activity from the rest of the day.`,
    ``,
    `THREE DISTINCT FLAGGING MECHANISMS (Use the right bucket — never lump everything together):`,
    `1. "high_confidence_flags": You have HIGH confidence the user accessed explicit content, erotica, pornography, or clearly violated the active strictness tier / custom watch-out rules. Be objective and concise; never include graphic descriptions.`,
    `2. "review_recommended": Something that is NOT definitively explicit, OR is borderline/gray-area media, an unfamiliar/mixed-content site, or a pattern that might have been problematic for the user. Frame neutrally so the partner can decide whether to discuss it with the user.`,
    `3. "circumvention_notices": Any tool, OS/partition/boot change, VM, VPN/Tor, Task Manager/kill attempt, root/sideloading, unlogged browser attempt, daemon gap, silent/stale linked device (>36h without a heartbeat or never synced), or voluntary logging stop that COULD be used to circumvent the daily report — even if there may be a genuine legitimate use case. Always mention the possible legitimate use case (e.g., laptop powered off or unused) alongside the bypass risk (e.g., logger daemon stopped or autostart disabled), and recommend that the partner review it with the user. For silent devices (>36h no heartbeat), use "low" risk for 36–72h and "medium" risk for >72h, and set that device's device_integrity_summary status to "gaps_detected".`,
    ``,
    `OVERALL STATUS RULE:`,
    `- "high_confidence" if high_confidence_flags is non-empty`,
    `- else "integrity_notice" if circumvention_notices has any medium/high risk item`,
    `- else "review_recommended" if review_recommended is non-empty or circumvention_notices is non-empty`,
    `- else "clean"`,
    ``,
    `OUTPUT FORMAT — Respond with ONLY valid JSON (no markdown fences, no commentary outside JSON):`,
    `{
  "overall_status": "clean" | "review_recommended" | "integrity_notice" | "high_confidence",
  "executive_summary": "When clean: 1-2 brief, very broad sentences confirming no concerning activity (do NOT list specific benign sites, searches, apps, or personal routines). When items are flagged: 2-3 calm, objective sentences focused strictly on what the partner needs to know.",
  "clean_highlights": ["Leave empty ([]) or at most 1 very broad, non-specific note — never narrate benign sites, searches, videos, apps, or daily routines"],
  "high_confidence_flags": [
    {
      "id": "hc_1",
      "timestamp": "HH:MM or ISO",
      "device": "Device Name",
      "title": "Short neutral headline",
      "category": "explicit_content | erotica | suggestive_media | custom_watch_out",
      "summary": "Clear, non-graphic explanation of what occurred and why it was flagged.",
      "evidence": ["domain / title / duration"]
    }
  ],
  "review_recommended": [
    {
      "id": "rev_1",
      "timestamp": "HH:MM or ISO",
      "device": "Device Name",
      "title": "Short neutral headline",
      "summary": "Why this might be worth a check-in.",
      "context_notes": "Nuance or plausible benign context.",
      "suggested_question": "Gentle, non-accusatory question the partner could ask."
    }
  ],
  "circumvention_notices": [
    {
      "id": "circ_1",
      "timestamp": "HH:MM or ISO",
      "device": "Device Name",
      "title": "Short headline (e.g., VirtualBox installed / Unlogged browser opened)",
      "risk_level": "low" | "medium" | "high",
      "legitimate_use_note": "Possible legitimate reason this exists.",
      "bypass_risk": "How this could bypass daily accountability logging.",
      "recommendation": "Suggested action for partner to review with user."
    }
  ],
  "device_integrity_summary": [
    {
      "device": "Device Name",
      "status": "healthy" | "gaps_detected" | "stopped_by_user" | "tamper_alert",
      "note": "Brief logging/integrity status only (do not summarize benign personal activity)"
    }
  ]
}`
  );

  return sections.join("\n");
}

// ── Multi-Provider AI Dispatcher (BYOK + Managed Gemini Fallback) ────────────

export interface AiCallResult {
  text: string;
  model: string;
  provider: ByokProvider;
  tier_used: AiTier;
  token_usage?: { input?: number; output?: number; total?: number };
  truncated?: boolean;
  error?: string;
}

export type GeminiThinkingLevel = "low" | "medium" | "high" | "xhigh";

export async function callReasoningModel(
  settings: AiUserSettings,
  systemPrompt: string,
  userContent: string,
  opts?: { modelOverride?: string; thinkingLevel?: GeminiThinkingLevel }
): Promise<AiCallResult> {
  const serverGeminiKey = process.env.AI_PROVIDER_KEY || "";

  // Managed tier → call server Gemini directly
  if (settings.ai_tier === "managed") {
    if (!serverGeminiKey) {
      return {
        text: "",
        model: opts?.modelOverride || DEFAULT_GEMINI_MODEL,
        provider: "gemini",
        tier_used: "managed",
        error: "Server managed AI key (AI_PROVIDER_KEY) is not configured.",
      };
    }
    return callGeminiWithFallback(
      serverGeminiKey,
      opts?.modelOverride || DEFAULT_GEMINI_MODEL,
      systemPrompt,
      userContent,
      settings.enable_web_grounding,
      "managed",
      opts?.thinkingLevel
    );
  }

  // Free / BYOK tier → try user's key first (custom endpoints may allow blank key, e.g. Ollama)
  const canTryByok =
    Boolean(settings.byok_api_key) ||
    (settings.byok_provider === "custom" && Boolean(settings.byok_base_url));

  if (canTryByok) {
    const entry = getProviderEntry(settings.byok_provider);
    const model = settings.byok_model || entry.defaultModel;
    let res: AiCallResult;

    if (settings.byok_provider === "gemini") {
      res = await callGeminiWithFallback(
        settings.byok_api_key || "",
        model || DEFAULT_GEMINI_MODEL,
        systemPrompt,
        userContent,
        settings.enable_web_grounding,
        "byok"
      );
    } else if (settings.byok_provider === "anthropic") {
      res = await callAnthropic(
        settings.byok_api_key || "",
        model || DEFAULT_ANTHROPIC_MODEL,
        systemPrompt,
        userContent,
        settings.enable_web_grounding
      );
    } else {
      const baseUrl =
        settings.byok_provider === "custom"
          ? (settings.byok_base_url || "").trim()
          : entry.baseUrl || "https://api.openai.com/v1";
      res = await callOpenAICompatible(
        settings.byok_provider,
        baseUrl,
        settings.byok_api_key || "",
        model,
        systemPrompt,
        userContent,
        settings.enable_web_grounding
      );
    }

    if (!res.error) return res;

    // Optional managed Gemini fallback for paid/hybrid accounts
    if (settings.managed_fallback_enabled && serverGeminiKey) {
      console.warn(
        `BYOK call failed (${res.error}); falling back to managed Gemini`
      );
      return callGeminiWithFallback(
        serverGeminiKey,
        DEFAULT_GEMINI_MODEL,
        systemPrompt,
        userContent,
        settings.enable_web_grounding,
        "managed"
      );
    }
    return res;
  }

  // No BYOK key set — use managed fallback if enabled
  if (settings.managed_fallback_enabled && serverGeminiKey) {
    return callGeminiWithFallback(
      serverGeminiKey,
      DEFAULT_GEMINI_MODEL,
      systemPrompt,
      userContent,
      settings.enable_web_grounding,
      "managed"
    );
  }

  return {
    text: "",
    model: settings.byok_model || DEFAULT_GEMINI_MODEL,
    provider: settings.byok_provider,
    tier_used: "byok",
    error:
      "No API key configured. Add your own API key in AI Policy & Settings (Free tier) or switch to the Managed plan.",
  };
}

async function callGeminiWithFallback(
  apiKey: string,
  primaryModel: string,
  systemPrompt: string,
  userContent: string,
  enableGrounding: boolean,
  tierUsed: AiTier,
  thinkingLevel?: GeminiThinkingLevel
): Promise<AiCallResult> {
  const first = await callGeminiOnce(
    apiKey,
    primaryModel,
    systemPrompt,
    userContent,
    enableGrounding,
    tierUsed,
    thinkingLevel
  );
  if (!first.error) return first;

  // If primary model is unavailable on this key (e.g. 404/unsupported) or grounding
  // failed, fall back cleanly to the workhorse model.
  if (
    primaryModel !== FALLBACK_GEMINI_MODEL &&
    (first.error.includes("404") ||
      first.error.includes("not found") ||
      first.error.includes("not supported"))
  ) {
    return callGeminiOnce(
      apiKey,
      FALLBACK_GEMINI_MODEL,
      systemPrompt,
      userContent,
      enableGrounding,
      tierUsed
    );
  }
  return first;
}

async function callGeminiOnce(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userContent: string,
  enableGrounding: boolean,
  tierUsed: AiTier,
  thinkingLevel?: GeminiThinkingLevel
): Promise<AiCallResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const generationConfig: Record<string, any> = {
    temperature: 0.2,
  };
  if (thinkingLevel && model.startsWith("gemini-4")) {
    generationConfig.thinkingConfig = { thinkingLevel };
  }

  const payload: any = {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: "user", parts: [{ text: userContent }] }],
    generationConfig,
    safetySettings: [
      { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
      { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
      { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
      { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
    ],
  };

  if (enableGrounding) {
    payload.tools = [{ google_search: {} }];
  } else {
    payload.generationConfig.responseMimeType = "application/json";
  }

  let resp: Response | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch {
      resp = null;
    }
    if (resp && resp.ok) break;
    const transient =
      !resp || [429, 500, 502, 503, 504].includes(resp.status);
    if (!transient || attempt === 2) break;
    await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
  }

  if (!resp || !resp.ok) {
    let detail = resp ? `HTTP ${resp.status}` : "network error";
    try {
      if (resp) {
        const err = await resp.json();
        if (err?.error?.message) detail = `${detail}: ${err.error.message}`;
      }
    } catch {
      /* ignore */
    }
    return {
      text: "",
      model,
      provider: "gemini",
      tier_used: tierUsed,
      error: detail,
    };
  }

  const data = await resp.json();
  const candidate = data?.candidates?.[0];
  const parts = candidate?.content?.parts || [];
  const text = parts
    .map((p: any) => (typeof p?.text === "string" ? p.text : ""))
    .join("")
    .trim();
  const finishReason = String(candidate?.finishReason || "");

  const u = data?.usageMetadata || {};
  return {
    text,
    model,
    provider: "gemini",
    tier_used: tierUsed,
    token_usage: {
      input: u.promptTokenCount,
      output: u.candidatesTokenCount,
      total: u.totalTokenCount,
    },
    truncated: finishReason === "MAX_TOKENS",
    error: text ? undefined : "Empty response from Gemini",
  };
}

async function callAnthropic(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userContent: string,
  enableWebSearch: boolean
): Promise<AiCallResult> {
  const sendOnce = async (withSearch: boolean): Promise<AiCallResult> => {
    try {
      const payload: Record<string, any> = {
        model,
        max_tokens: 8192,
        temperature: 0.2,
        system: systemPrompt,
        messages: [{ role: "user", content: userContent }],
      };
      if (withSearch) {
        payload.tools = [
          { type: "web_search_20250305", name: "web_search", max_uses: 5 },
        ];
      }
      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => "");
        return {
          text: "",
          model,
          provider: "anthropic",
          tier_used: "byok",
          error: `HTTP ${resp.status}: ${errText.slice(0, 220)}`,
        };
      }
      const data = await resp.json();
      const text = (data?.content || [])
        .map((c: any) => (c?.type === "text" ? c.text : ""))
        .join("")
        .trim();
      return {
        text,
        model,
        provider: "anthropic",
        tier_used: "byok",
        token_usage: {
          input: data?.usage?.input_tokens,
          output: data?.usage?.output_tokens,
          total:
            (data?.usage?.input_tokens || 0) + (data?.usage?.output_tokens || 0),
        },
        truncated: data?.stop_reason === "max_tokens",
        error: text ? undefined : "Empty response from Anthropic",
      };
    } catch (err: any) {
      return {
        text: "",
        model,
        provider: "anthropic",
        tier_used: "byok",
        error: err?.message || "Anthropic request failed",
      };
    }
  };

  const first = await sendOnce(enableWebSearch);
  if (first.error && enableWebSearch && first.error.includes("HTTP 400")) {
    // Graceful fallback if this Anthropic org/key doesn't have web_search enabled
    return sendOnce(false);
  }
  return first;
}

/**
 * Call OpenAI / xAI Responses API with native `web_search` tool enabled.
 */
async function callResponsesApiWithSearch(
  provider: ByokProvider,
  baseUrl: string,
  apiKey: string,
  model: string,
  systemPrompt: string,
  userContent: string
): Promise<AiCallResult> {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/responses`;
  try {
    const resp = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        instructions: systemPrompt,
        input: userContent,
        tools: [{ type: "web_search" }],
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      return {
        text: "",
        model,
        provider,
        tier_used: "byok",
        error: `HTTP ${resp.status}: ${errText.slice(0, 220)}`,
      };
    }
    const data = await resp.json();
    // Responses API returns `output_text` or `output[].content[].text`
    let text = typeof data?.output_text === "string" ? data.output_text.trim() : "";
    if (!text && Array.isArray(data?.output)) {
      text = data.output
        .flatMap((o: any) => (Array.isArray(o?.content) ? o.content : []))
        .map((c: any) => (typeof c?.text === "string" ? c.text : ""))
        .join("")
        .trim();
    }
    return {
      text,
      model,
      provider,
      tier_used: "byok",
      token_usage: {
        input: data?.usage?.input_tokens,
        output: data?.usage?.output_tokens,
        total: data?.usage?.total_tokens,
      },
      truncated:
        data?.status === "incomplete" &&
        data?.incomplete_details?.reason === "max_output_tokens",
      error: text ? undefined : `Empty response from ${provider} responses API`,
    };
  } catch (err: any) {
    return {
      text: "",
      model,
      provider,
      tier_used: "byok",
      error: err?.message || `${provider} responses request failed`,
    };
  }
}

async function callOpenAICompatible(
  provider: ByokProvider,
  baseUrl: string,
  apiKey: string,
  model: string,
  systemPrompt: string,
  userContent: string,
  enableWebSearch: boolean
): Promise<AiCallResult> {
  const urlErr = validateSafeExternalBaseUrl(baseUrl);
  if (urlErr) {
    return {
      text: "",
      model,
      provider,
      tier_used: "byok",
      error: urlErr,
    };
  }
  if (!model) {
    return {
      text: "",
      model: "",
      provider,
      tier_used: "byok",
      error: "Please specify a model ID for this provider.",
    };
  }

  // OpenAI & xAI native web search via /v1/responses (falls back to chat/completions on error)
  if (enableWebSearch && (provider === "openai" || provider === "xai") && apiKey) {
    const searchRes = await callResponsesApiWithSearch(
      provider,
      baseUrl,
      apiKey,
      model,
      systemPrompt,
      userContent
    );
    if (!searchRes.error) return searchRes;
  }

  // OpenRouter supports universal web grounding on any model via `:online` suffix
  const effectiveModel =
    provider === "openrouter" && enableWebSearch && !model.endsWith(":online")
      ? `${model}:online`
      : model;

  const endpoint = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    headers["Authorization"] = `Bearer ${apiKey}`;
  }
  if (provider === "openrouter") {
    headers["HTTP-Referer"] =
      process.env.NEXT_PUBLIC_APP_URL || "https://temperance-app.vercel.app";
    headers["X-Title"] = "Temperance Daily Review";
  }

  const bodyObj: Record<string, any> = {
    model: effectiveModel,
    temperature: 0.2,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userContent },
    ],
  };

  if (["openai", "xai", "deepseek", "mistral", "groq"].includes(provider)) {
    bodyObj.response_format = { type: "json_object" };
  }

  try {
    const resp = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(bodyObj),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      return {
        text: "",
        model: effectiveModel,
        provider,
        tier_used: "byok",
        error: `HTTP ${resp.status}: ${errText.slice(0, 220)}`,
      };
    }
    const data = await resp.json();
    const choice = data?.choices?.[0];
    const text = (choice?.message?.content || "").trim();
    return {
      text,
      model: effectiveModel,
      provider,
      tier_used: "byok",
      token_usage: {
        input: data?.usage?.prompt_tokens,
        output: data?.usage?.completion_tokens,
        total: data?.usage?.total_tokens,
      },
      truncated: choice?.finish_reason === "length",
      error: text ? undefined : `Empty response from ${provider}`,
    };
  } catch (err: any) {
    return {
      text: "",
      model: effectiveModel,
      provider,
      tier_used: "byok",
      error: err?.message || `${provider} request failed`,
    };
  }
}

// ── JSON Extraction & Normalization ──────────────────────────────────────────

export function extractJsonObject(raw: string): any {
  let cleaned = raw.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    const first = cleaned.indexOf("{");
    const last = cleaned.lastIndexOf("}");
    if (first >= 0 && last > first) {
      return JSON.parse(cleaned.slice(first, last + 1));
    }
    throw new Error("AI response did not contain valid JSON");
  }
}

export function normalizeDailyReport(
  parsed: any,
  stats: {
    total_events: number;
    devices_active: number;
    report_date: string;
    chunks_reviewed?: number;
  }
): DailyReportPayload {
  const hc: HighConfidenceFlag[] = Array.isArray(parsed?.high_confidence_flags)
    ? parsed.high_confidence_flags.map((f: any, i: number) => ({
        id: String(f?.id || `hc_${i + 1}`),
        timestamp: String(f?.timestamp || ""),
        device: String(f?.device || "Unknown"),
        title: String(f?.title || "Flagged Activity"),
        category: String(f?.category || "explicit_content"),
        summary: String(f?.summary || ""),
        evidence: Array.isArray(f?.evidence) ? f.evidence.map(String) : [],
      }))
    : [];

  const rev: ReviewRecommendedItem[] = Array.isArray(parsed?.review_recommended)
    ? parsed.review_recommended.map((r: any, i: number) => ({
        id: String(r?.id || `rev_${i + 1}`),
        timestamp: String(r?.timestamp || ""),
        device: String(r?.device || "Unknown"),
        title: String(r?.title || "Item for Discussion"),
        summary: String(r?.summary || ""),
        context_notes: String(r?.context_notes || ""),
        suggested_question: String(r?.suggested_question || ""),
      }))
    : [];

  const circ: CircumventionNotice[] = Array.isArray(
    parsed?.circumvention_notices
  )
    ? parsed.circumvention_notices.map((c: any, i: number) => ({
        id: String(c?.id || `circ_${i + 1}`),
        timestamp: String(c?.timestamp || ""),
        device: String(c?.device || "Unknown"),
        title: String(c?.title || "Device Integrity Notice"),
        risk_level: (["low", "medium", "high"].includes(c?.risk_level)
          ? c.risk_level
          : "medium") as "low" | "medium" | "high",
        legitimate_use_note: String(c?.legitimate_use_note || ""),
        bypass_risk: String(c?.bypass_risk || ""),
        recommendation: String(c?.recommendation || ""),
      }))
    : [];

  const devSummary: DeviceIntegritySummary[] = Array.isArray(
    parsed?.device_integrity_summary
  )
    ? parsed.device_integrity_summary.map((d: any) => ({
        device: String(d?.device || "Device"),
        status: (["healthy", "gaps_detected", "stopped_by_user", "tamper_alert"].includes(
          d?.status
        )
          ? d.status
          : "healthy") as DeviceIntegritySummary["status"],
        note: String(d?.note || ""),
      }))
    : [];

  // Re-derive overall_status deterministically so the badge always matches the findings
  let status: ReportStatus = "clean";
  if (hc.length > 0) {
    status = "high_confidence";
  } else if (circ.some((c) => c.risk_level === "high" || c.risk_level === "medium")) {
    status = "integrity_notice";
  } else if (rev.length > 0 || circ.length > 0) {
    status = "review_recommended";
  }

  return {
    overall_status: status,
    executive_summary: String(
      parsed?.executive_summary ||
        (status === "clean"
          ? "No concerning activity or device integrity issues were found today."
          : "Daily accountability review completed.")
    ),
    clean_highlights: Array.isArray(parsed?.clean_highlights)
      ? parsed.clean_highlights
          .map((h: any) => String(h || "").trim())
          .filter(Boolean)
          .slice(0, 2)
      : [],
    high_confidence_flags: hc,
    review_recommended: rev,
    circumvention_notices: circ,
    device_integrity_summary: devSummary,
    stats,
  };
}

// ── Multi-Part Report Merger & Chunked AI Runner ─────────────────────────────

function normalizeDedupKey(s: string): string {
  return String(s || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function parseTimestampMs(ts: string): number | null {
  if (!ts) return null;
  const iso = Date.parse(ts);
  if (Number.isFinite(iso)) return iso;
  const hm = ts.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (hm) {
    return (Number(hm[1]) * 3600 + Number(hm[2]) * 60 + Number(hm[3] || 0)) * 1000;
  }
  return null;
}

function timestampsCloseOrMissing(a: string, b: string): boolean {
  const ta = a.trim();
  const tb = b.trim();
  if (!ta || !tb || ta === tb) return true;
  const ma = parseTimestampMs(ta);
  const mb = parseTimestampMs(tb);
  if (ma === null || mb === null) return false;
  return Math.abs(ma - mb) <= 5 * 60 * 1000;
}

const RISK_RANK: Record<"low" | "medium" | "high", number> = {
  low: 1,
  medium: 2,
  high: 3,
};

const DEVICE_STATUS_RANK: Record<DeviceIntegritySummary["status"], number> = {
  healthy: 0,
  gaps_detected: 1,
  stopped_by_user: 2,
  tamper_alert: 3,
};

/**
 * Combines 1 or more partial DailyReportPayloads produced by chronological
 * chunk reviews into a single unified, deduplicated DailyReportPayload.
 */
export function mergeDailyReports(
  partialReports: DailyReportPayload[],
  stats: {
    total_events: number;
    devices_active: number;
    report_date: string;
    chunks_reviewed?: number;
  }
): DailyReportPayload {
  if (partialReports.length === 0) {
    return {
      overall_status: "clean",
      executive_summary:
        "No concerning activity or device integrity issues were found today.",
      clean_highlights: [],
      high_confidence_flags: [],
      review_recommended: [],
      circumvention_notices: [],
      device_integrity_summary: [],
      stats,
    };
  }

  if (partialReports.length === 1) {
    return {
      ...partialReports[0],
      stats,
    };
  }

  // 1. Merge & deduplicate high_confidence_flags
  const hc: HighConfidenceFlag[] = [];
  const hcIndex = new Map<string, number>();
  for (const part of partialReports) {
    for (const f of part.high_confidence_flags || []) {
      const key = `${normalizeDedupKey(f.device)}|${normalizeDedupKey(f.title)}|${normalizeDedupKey(f.timestamp)}`;
      const existingIdx = hcIndex.get(key);
      if (existingIdx !== undefined) {
        const existing = hc[existingIdx];
        const mergedEvidence = Array.from(
          new Set([...(existing.evidence || []), ...(f.evidence || [])].filter(Boolean))
        );
        existing.evidence = mergedEvidence;
      } else {
        hcIndex.set(key, hc.length);
        hc.push({ ...f, id: `hc_${hc.length + 1}` });
      }
    }
  }

  // 2. Merge & deduplicate review_recommended
  const rev: ReviewRecommendedItem[] = [];
  const revSeen = new Set<string>();
  for (const part of partialReports) {
    for (const r of part.review_recommended || []) {
      const key = `${normalizeDedupKey(r.device)}|${normalizeDedupKey(r.title)}|${normalizeDedupKey(r.timestamp)}`;
      if (revSeen.has(key)) continue;
      revSeen.add(key);
      rev.push({ ...r, id: `rev_${rev.length + 1}` });
    }
  }

  // 3. Merge & deduplicate circumvention_notices (handling device-header duplicates across parts)
  const circ: CircumventionNotice[] = [];
  for (const part of partialReports) {
    for (const c of part.circumvention_notices || []) {
      const match = circ.find(
        (existing) =>
          normalizeDedupKey(existing.device) === normalizeDedupKey(c.device) &&
          normalizeDedupKey(existing.title) === normalizeDedupKey(c.title) &&
          timestampsCloseOrMissing(existing.timestamp, c.timestamp)
      );
      if (match) {
        if (RISK_RANK[c.risk_level] > RISK_RANK[match.risk_level]) {
          match.risk_level = c.risk_level;
        }
        if (!match.timestamp && c.timestamp) match.timestamp = c.timestamp;
      } else {
        circ.push({ ...c, id: `circ_${circ.length + 1}` });
      }
    }
  }

  // 4. Merge device_integrity_summary per device (keeping highest severity)
  const devMap = new Map<
    string,
    { device: string; status: DeviceIntegritySummary["status"]; notes: string[] }
  >();
  for (const part of partialReports) {
    for (const d of part.device_integrity_summary || []) {
      const key = d.device.trim().toLowerCase() || "device";
      const cur = devMap.get(key);
      const note = d.note.trim();
      if (!cur) {
        devMap.set(key, {
          device: d.device,
          status: d.status,
          notes: note ? [note] : [],
        });
      } else {
        const curRank = DEVICE_STATUS_RANK[cur.status];
        const nextRank = DEVICE_STATUS_RANK[d.status];
        if (nextRank > curRank) {
          cur.status = d.status;
          cur.notes = note ? [note] : [];
        } else if (nextRank === curRank && note && cur.status !== "healthy") {
          if (!cur.notes.some((n) => normalizeDedupKey(n) === normalizeDedupKey(note))) {
            cur.notes.push(note);
          }
        }
      }
    }
  }
  const devSummary: DeviceIntegritySummary[] = Array.from(devMap.values()).map((d) => ({
    device: d.device,
    status: d.status,
    note: d.notes.join("; "),
  }));

  // 5. Re-derive overall_status deterministically
  let status: ReportStatus = "clean";
  if (hc.length > 0) {
    status = "high_confidence";
  } else if (circ.some((c) => c.risk_level === "high" || c.risk_level === "medium")) {
    status = "integrity_notice";
  } else if (rev.length > 0 || circ.length > 0) {
    status = "review_recommended";
  }

  // 6. Compose unified executive_summary & clean_highlights
  let executiveSummary: string;
  let cleanHighlights: string[] = [];

  if (status === "clean") {
    executiveSummary =
      "Normal everyday device usage today with no concerning searches, content, or device integrity issues detected.";
    cleanHighlights = [];
  } else {
    const nonCleanSummaries = Array.from(
      new Set(
        partialReports
          .filter((p) => p.overall_status !== "clean")
          .map((p) => p.executive_summary.trim())
          .filter(Boolean)
      )
    );
    executiveSummary =
      nonCleanSummaries.length > 0
        ? nonCleanSummaries.join(" ")
        : "Daily accountability review completed with items requiring attention.";
    cleanHighlights = [];
  }

  return {
    overall_status: status,
    executive_summary: executiveSummary,
    clean_highlights: cleanHighlights,
    high_confidence_flags: hc,
    review_recommended: rev,
    circumvention_notices: circ,
    device_integrity_summary: devSummary,
    stats,
  };
}

function isContextLengthError(err?: string): boolean {
  if (!err) return false;
  return /context[_\s-]?length|maximum context|too many tokens|token limit|prompt is too long|request too large|payload too large|input.*too long|exceeds.*(limit|maximum)|HTTP 413/i.test(
    err
  );
}

function addTokenUsage(
  a?: { input?: number; output?: number; total?: number },
  b?: { input?: number; output?: number; total?: number }
): { input?: number; output?: number; total?: number } | undefined {
  if (!a && !b) return undefined;
  const input = (a?.input || 0) + (b?.input || 0);
  const output = (a?.output || 0) + (b?.output || 0);
  const total = (a?.total || 0) + (b?.total || 0) || input + output;
  return {
    input: input || undefined,
    output: output || undefined,
    total: total || undefined,
  };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  const workers = Array.from(
    { length: Math.min(Math.max(1, concurrency), items.length) },
    async () => {
      while (true) {
        const idx = nextIdx++;
        if (idx >= items.length) break;
        results[idx] = await fn(items[idx], idx);
      }
    }
  );
  await Promise.all(workers);
  return results;
}

export interface DailyReviewRunResult {
  report: DailyReportPayload;
  modelUsed: string;
  provider: ByokProvider;
  model: string;
  aiTier: AiTier;
  tokenUsage?: { input?: number; output?: number; total?: number };
  chunksReviewed: number;
  error?: string;
}

/**
 * Runs a complete daily AI review across 1 or more chronological digest chunks so
 * large days are NEVER truncated. Automatically splits a chunk in half if the model
 * reports output truncation (`MAX_TOKENS` / `length`), returns truncated JSON, or
 * hits a provider context-length limit.
 */
export async function reviewDailyActivity(
  settings: AiUserSettings,
  systemPrompt: string,
  reportDate: string,
  devices: DeviceStatusSnapshot[],
  events: ActivityEventInput[],
  opts?: {
    modelOverride?: string;
    thinkingLevel?: GeminiThinkingLevel;
    maxChunkChars?: number;
    callModel?: typeof callReasoningModel;
  }
): Promise<DailyReviewRunResult> {
  const callModel = opts?.callModel || callReasoningModel;
  const maxChunkChars = opts?.maxChunkChars ?? MAX_DIGEST_CHARS;
  const { chunks, stats } = compileDailyDigestChunks(
    reportDate,
    devices,
    events,
    maxChunkChars
  );

  const totalEventsByDevice = new Map<number, number>();
  for (const e of events) {
    totalEventsByDevice.set(e.device_id, (totalEventsByDevice.get(e.device_id) || 0) + 1);
  }

  interface LeafOutcome {
    partials: DailyReportPayload[];
    provider: ByokProvider;
    model: string;
    tierUsed: AiTier;
    tokenUsage?: { input?: number; output?: number; total?: number };
    chunksCount: number;
    error?: string;
  }

  const evaluateEvents = async (
    chunkEvents: ActivityEventInput[],
    partIndex: number,
    partTotal: number,
    depth: number,
    preRenderedDigest?: string
  ): Promise<LeafOutcome> => {
    const digestText =
      preRenderedDigest ??
      renderDigestFromSortedEvents(
        reportDate,
        devices,
        chunkEvents,
        partTotal > 1
          ? {
              index: partIndex,
              total: partTotal,
              totalDayEvents: stats.total_events,
              totalEventsByDevice,
            }
          : undefined
      );

    const aiRes = await callModel(settings, systemPrompt, digestText, {
      modelOverride: opts?.modelOverride,
      thinkingLevel: opts?.thinkingLevel,
    });

    const canAutoSplit = depth < MAX_AUTO_SPLIT_DEPTH && chunkEvents.length >= 4;

    // Auto-split if the provider hit context length or truncated output
    if (aiRes.error) {
      if (canAutoSplit && isContextLengthError(aiRes.error)) {
        const [left, right] = splitEventsInHalf(chunkEvents);
        if (left.length > 0 && right.length > 0) {
          const [lOut, rOut] = await Promise.all([
            evaluateEvents(left, 1, 2, depth + 1),
            evaluateEvents(right, 2, 2, depth + 1),
          ]);
          const err = lOut.error || rOut.error;
          return {
            partials: [...lOut.partials, ...rOut.partials],
            provider: lOut.provider,
            model: lOut.model,
            tierUsed: lOut.tierUsed,
            tokenUsage: addTokenUsage(lOut.tokenUsage, rOut.tokenUsage),
            chunksCount: lOut.chunksCount + rOut.chunksCount,
            error: err,
          };
        }
      }
      return {
        partials: [],
        provider: aiRes.provider,
        model: aiRes.model,
        tierUsed: aiRes.tier_used,
        tokenUsage: aiRes.token_usage,
        chunksCount: 1,
        error: aiRes.error,
      };
    }

    let parsed: any = null;
    let parseError: string | null = null;
    try {
      parsed = extractJsonObject(aiRes.text);
    } catch (e: any) {
      parseError = e?.message || "Invalid JSON from AI";
    }

    if ((aiRes.truncated || parseError) && canAutoSplit) {
      const [left, right] = splitEventsInHalf(chunkEvents);
      if (left.length > 0 && right.length > 0) {
        const [lOut, rOut] = await Promise.all([
          evaluateEvents(left, 1, 2, depth + 1),
          evaluateEvents(right, 2, 2, depth + 1),
        ]);
        const err = lOut.error || rOut.error;
        return {
          partials: [...lOut.partials, ...rOut.partials],
          provider: lOut.provider,
          model: lOut.model,
          tierUsed: lOut.tierUsed,
          tokenUsage: addTokenUsage(
            aiRes.token_usage,
            addTokenUsage(lOut.tokenUsage, rOut.tokenUsage)
          ),
          chunksCount: lOut.chunksCount + rOut.chunksCount,
          error: err,
        };
      }
    }

    if (parseError) {
      return {
        partials: [],
        provider: aiRes.provider,
        model: aiRes.model,
        tierUsed: aiRes.tier_used,
        tokenUsage: aiRes.token_usage,
        chunksCount: 1,
        error: parseError,
      };
    }

    const partReport = normalizeDailyReport(parsed, {
      total_events: chunkEvents.length,
      devices_active: new Set(chunkEvents.map((e) => e.device_id)).size,
      report_date: reportDate,
    });

    return {
      partials: [partReport],
      provider: aiRes.provider,
      model: aiRes.model,
      tierUsed: aiRes.tier_used,
      tokenUsage: aiRes.token_usage,
      chunksCount: 1,
    };
  };

  const outcomes = await mapWithConcurrency(
    chunks,
    CHUNK_CONCURRENCY,
    (chunk) =>
      evaluateEvents(chunk.events, chunk.index, chunk.total, 0, chunk.digestText)
  );

  let totalUsage: { input?: number; output?: number; total?: number } | undefined;
  let totalChunks = 0;
  const allPartials: DailyReportPayload[] = [];
  let firstError: string | undefined;

  for (const o of outcomes) {
    totalUsage = addTokenUsage(totalUsage, o.tokenUsage);
    totalChunks += o.chunksCount;
    if (o.error && !firstError) firstError = o.error;
    allPartials.push(...o.partials);
  }

  const firstMeta = outcomes[0];
  const provider: ByokProvider = firstMeta?.provider || settings.byok_provider;
  const model = firstMeta?.model || settings.byok_model || DEFAULT_GEMINI_MODEL;
  const aiTier: AiTier = firstMeta?.tierUsed || settings.ai_tier;
  const modelUsed = `${provider}:${model}`;

  const fullStats = {
    ...stats,
    report_date: reportDate,
    chunks_reviewed: totalChunks,
  };

  if (firstError) {
    return {
      report: mergeDailyReports([], fullStats),
      modelUsed,
      provider,
      model,
      aiTier,
      tokenUsage: totalUsage,
      chunksReviewed: totalChunks,
      error: firstError,
    };
  }

  const mergedReport = mergeDailyReports(allPartials, fullStats);
  return {
    report: mergedReport,
    modelUsed,
    provider,
    model,
    aiTier,
    tokenUsage: totalUsage,
    chunksReviewed: totalChunks,
  };
}

// ── End-to-End Daily Report Runner ───────────────────────────────────────────

export async function generateDailyReportForUser(
  userId: number,
  reportDate?: string
): Promise<{
  reportId: number;
  reportDate: string;
  report: DailyReportPayload;
  modelUsed: string;
  aiTier: AiTier;
}> {
  const settings = await getAiUserSettings(userId);
  const dateStr = reportDate || getLocalDateString(settings.timezone);
  const { windowStart, windowEnd } = computeLocalDayWindowUtc(dateStr, settings.timezone);
  // Also sweep any previously unreviewed events from the past 14 days that synced late
  // after a device was offline (Wi-Fi/network off).
  const catchupCutoff = new Date(Date.parse(windowStart) - 14 * 24 * 60 * 60 * 1000).toISOString();

  const [rules, deviceRows, eventRows, exemptRows] = await Promise.all([
    getActiveContextRules(userId),
    queryAll(
      `SELECT id, name, platform, logging_status, logging_stopped_at, last_seen
       FROM devices WHERE user_id = ? AND (app_type IS NULL OR app_type = 'temperance')`,
      [userId]
    ),
    queryAll(
      `SELECT e.*, COALESCE(d.name, 'Removed Device') as device_name, COALESCE(d.platform, 'unknown') as device_platform
       FROM activity_events e
       LEFT JOIN devices d ON d.id = e.device_id
       WHERE e.user_id = ?
         AND (
           (e.timestamp >= ? AND e.timestamp <= ?)
           OR (e.reviewed_report_id IS NULL AND e.timestamp <= ? AND e.timestamp >= ?)
         )
       ORDER BY e.timestamp ASC`,
      [userId, windowStart, windowEnd, windowEnd, catchupCutoff]
    ),
    queryAll(
      `SELECT app_identifier, display_name, platform, reason
       FROM app_exemptions WHERE user_id = ? ORDER BY created_at DESC`,
      [userId]
    ),
  ]);

  const exemptApps: AppExemptionItem[] = exemptRows.map((r) => ({
    app_identifier: String(r.app_identifier),
    display_name: String(r.display_name),
    platform: String(r.platform || "all"),
    reason: String(r.reason || ""),
  }));

  const devices: DeviceStatusSnapshot[] = deviceRows.map((d) => ({
    id: Number(d.id),
    name: String(d.name),
    platform: String(d.platform || "unknown"),
    logging_status: String(d.logging_status || "active"),
    logging_stopped_at: d.logging_stopped_at ? String(d.logging_stopped_at) : null,
    last_seen: d.last_seen ? String(d.last_seen) : null,
  }));

  const events: ActivityEventInput[] = eventRows.map((e) => {
    const domain = e.domain ? String(e.domain) : null;
    const rawTitle = e.title ? decrypt(String(e.title)) : null;
    const rawUrl = e.url ? decrypt(String(e.url)) : null;
    const rawSnippet = e.snippet ? decrypt(String(e.snippet)) : null;
    const scrubOn = settings.pii_scrubbing_enabled;
    const pTerms = settings.personal_redaction_terms;
    return {
      id: Number(e.id),
      device_id: Number(e.device_id),
      device_name: String(e.device_name || "Device"),
      platform: String(e.device_platform || "unknown"),
      timestamp: String(e.timestamp),
      event_type: String(e.event_type) as ActivityEventInput["event_type"],
      app_name: e.app_name ? String(e.app_name) : null,
      domain,
      title: scrubPiiText(rawTitle, pTerms, scrubOn),
      url: scrubPiiUrl(rawUrl, pTerms, scrubOn),
      snippet: isSensitiveSnippetDomain(domain)
        ? null
        : scrubPiiText(rawSnippet, pTerms, scrubOn),
      duration_sec: Number(e.duration_sec || 0),
      metadata: e.metadata ? safeJsonParse(decrypt(String(e.metadata))) : null,
    };
  });

  const activeDeviceIds = new Set(events.map((e) => e.device_id));
  const fullStats = {
    total_events: events.length,
    devices_active: activeDeviceIds.size,
    report_date: dateStr,
    chunks_reviewed: 1,
  };

  let reportPayload: DailyReportPayload;
  let modelUsed = "none";
  let aiTier: AiTier = settings.ai_tier;
  let tokenUsageJson: string | null = null;

  // Fast-path: if zero events AND all devices healthy (not stopped or silent >36h), skip API cost
  const anyStopped = devices.some((d) => d.logging_status !== "active");
  const anyStaleSilent = devices.some((d) => {
    const hrs = hoursSinceLastSeen(dateStr, d.last_seen);
    return hrs === null || hrs >= 36;
  });
  if (events.length === 0 && !anyStopped && !anyStaleSilent) {
    reportPayload = {
      overall_status: "clean",
      executive_summary:
        devices.length === 0
          ? "No devices were linked to this account yet."
          : "No activity was recorded on your linked devices today, and no integrity issues were detected.",
      clean_highlights: [],
      high_confidence_flags: [],
      review_recommended: [],
      circumvention_notices: [],
      device_integrity_summary: devices.map((d) => ({
        device: d.name,
        status: "healthy",
        note: `No activity logged; last seen ${d.last_seen || "never"}`,
      })),
      stats: fullStats,
    };
  } else {
    const systemPrompt = buildDailyReviewSystemPrompt(
      settings.strictness_level,
      rules,
      settings.enabled_categories,
      exemptApps
    );
    const reviewRes = await reviewDailyActivity(
      settings,
      systemPrompt,
      dateStr,
      devices,
      events
    );
    modelUsed = reviewRes.modelUsed;
    aiTier = reviewRes.aiTier;
    tokenUsageJson = reviewRes.tokenUsage ? JSON.stringify(reviewRes.tokenUsage) : null;

    if (reviewRes.error) {
      throw new Error(`AI review failed (${modelUsed}): ${reviewRes.error}`);
    }

    reportPayload = reviewRes.report;
  }

  const now = new Date().toISOString();
  await execute(
    `INSERT INTO daily_reports (
       user_id, report_date, status, strictness_level, summary, report_json,
       model_used, ai_tier, token_usage, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, report_date) DO UPDATE SET
       status=excluded.status,
       strictness_level=excluded.strictness_level,
       summary=excluded.summary,
       report_json=excluded.report_json,
       model_used=excluded.model_used,
       ai_tier=excluded.ai_tier,
       token_usage=excluded.token_usage,
       created_at=excluded.created_at`,
    [
      userId,
      dateStr,
      reportPayload.overall_status,
      settings.strictness_level,
      encrypt(reportPayload.executive_summary),
      encrypt(JSON.stringify(reportPayload)),
      modelUsed,
      aiTier,
      tokenUsageJson,
      now,
    ]
  );

  const saved = await queryOne(
    "SELECT id FROM daily_reports WHERE user_id = ? AND report_date = ?",
    [userId, dateStr]
  );
  const reportId = Number(saved?.id);

  // Mark every included event (today's + any delayed offline catch-up events) as reviewed
  if (eventRows.length > 0 && reportId) {
    const ids = eventRows.map((r) => Number(r.id)).filter((id) => Number.isFinite(id));
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      const ph = chunk.map(() => "?").join(",");
      await execute(
        `UPDATE activity_events SET reviewed_report_id = ?
         WHERE user_id = ? AND id IN (${ph})`,
        [reportId, userId, ...chunk]
      );
    }
  }

  const pruneCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  await execute(
    "DELETE FROM activity_events WHERE user_id = ? AND reviewed_report_id IS NOT NULL AND timestamp < ?",
    [userId, pruneCutoff]
  ).catch(() => {});

  return {
    reportId,
    reportDate: dateStr,
    report: reportPayload,
    modelUsed,
    aiTier,
  };
}

// ── First-Time Onboarding Circumvention Risk Audit ───────────────────────────

export async function runOnboardingAudit(
  userId: number,
  deviceId: number,
  platform: string,
  inventory: Record<string, any>
): Promise<{ auditId: number; audit: OnboardingAuditPayload; modelUsed: string }> {
  const settings = await getAiUserSettings(userId);

  const systemPrompt = `You are a digital accountability setup advisor for Temperance.
You are reviewing a one-time, read-only device readiness scan for a ${platform} device.
Your job is to spot things ALREADY on this device that could accidentally or intentionally allow bypassing daily activity logging (such as dual-boot OS partitions, virtual machines, WSL/containers, extra unlogged browsers, VPN/Tor clients, multiple OS user accounts, Android root/Magisk, Secure Folder / Work Profile / Dual Apps, sideloading enabled, or missing Android permissions/battery exemptions).

Be helpful, practical, and non-judgmental — recognize that many tools (like Docker, VirtualBox, or WSL) have legitimate work uses, and suggest either locking them down OR documenting them as partner-approved exceptions.

Respond with ONLY valid JSON:
{
  "overall_readiness": "strong" | "needs_attention" | "high_risk",
  "summary": "2-3 sentence summary of this device's accountability readiness.",
  "findings": [
    {
      "id": "audit_1",
      "title": "Short clear title",
      "severity": "high" | "medium" | "low" | "good",
      "category": "dual_boot | virtualization | browser | network | accounts | permissions | mobile_profile | system",
      "detail": "What was detected on the device.",
      "recommendation": "Concrete next step to address it or review with your partner."
    }
  ]
}`;

  const userContent = `Platform: ${platform}\nRead-only Device Inventory:\n${JSON.stringify(
    inventory,
    null,
    2
  ).slice(0, 25_000)}`;

  const aiRes = await callReasoningModel(settings, systemPrompt, userContent);
  if (aiRes.error) {
    throw new Error(`Onboarding audit failed: ${aiRes.error}`);
  }

  const parsed = extractJsonObject(aiRes.text);
  const findings: OnboardingAuditFinding[] = Array.isArray(parsed?.findings)
    ? parsed.findings.map((f: any, i: number) => ({
        id: String(f?.id || `audit_${i + 1}`),
        title: String(f?.title || "Finding"),
        severity: (["high", "medium", "low", "good"].includes(f?.severity)
          ? f.severity
          : "medium") as OnboardingAuditFinding["severity"],
        category: String(f?.category || "system"),
        detail: String(f?.detail || ""),
        recommendation: String(f?.recommendation || ""),
      }))
    : [];

  const audit: OnboardingAuditPayload = {
    overall_readiness: (["strong", "needs_attention", "high_risk"].includes(
      parsed?.overall_readiness
    )
      ? parsed.overall_readiness
      : findings.some((f) => f.severity === "high")
      ? "high_risk"
      : findings.some((f) => f.severity === "medium")
      ? "needs_attention"
      : "strong") as OnboardingAuditPayload["overall_readiness"],
    summary: String(parsed?.summary || "Device readiness scan completed."),
    findings,
  };

  const now = new Date().toISOString();
  await execute(
    `INSERT INTO onboarding_audits (user_id, device_id, platform, raw_inventory, audit_json, resolved_items, created_at)
     VALUES (?, ?, ?, ?, ?, '{}', ?)`,
    [
      userId,
      deviceId,
      platform,
      encrypt(JSON.stringify(inventory)),
      encrypt(JSON.stringify(audit)),
      now,
    ]
  );

  const row = await queryOne(
    "SELECT id FROM onboarding_audits WHERE user_id = ? AND device_id = ? ORDER BY id DESC LIMIT 1",
    [userId, deviceId]
  );

  return {
    auditId: Number(row?.id || 0),
    audit,
    modelUsed: `${aiRes.provider}:${aiRes.model}`,
  };
}

function safeJsonParse(raw: string): Record<string, any> | null {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
