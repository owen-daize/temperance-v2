import { NextRequest, NextResponse } from "next/server";
import { queryOne, execute } from "@/lib/db";
import { apiKeyFromRequest, deviceFromApiKey } from "@/lib/auth";

/**
 * Dominion global classification cache.
 *
 * The desktop app POSTs an unknown domain/app key; the server checks the
 * SHARED global cache (dominion_classifications) and only calls the AI on a
 * true miss — so any given key is sent to the model at most once across ALL
 * users/devices. This is what makes per-user API cost approach zero as the
 * cache fills with the common web.
 *
 * Auth: device API key via x-api-key. Request: { key, url?, title? }.
 * Response: { category, monitor, source: "global" | "ai" }.
 */

const VALID = new Set(["productive", "non-productive", "entertainment"]);

// Kept in sync with dominion/classifier.py's _AI_PROMPT.
const PROMPT = `You are a screen-time classifier. Classify the given app, website, or content item into exactly one category:

- productive: work, education, coding, writing, communication (email, work chat), finance/banking, spiritual/religious, reference/documentation, AND every operating-system or utility surface — terminals and shells, system settings and control panels, file managers, the desktop/home screen, app launchers, package managers, developer tools, password managers, calculators.
- non-productive: social media, short-form feeds, image boards, shopping, general news/aggregators, memes, general-purpose AI chat.
- entertainment: games, movies, TV, streaming video, music videos, casual/leisure video, novels/fiction, sports.

Rules:
- Anything that is part of the operating system, a desktop environment, or a system/developer utility is ALWAYS productive — never non-productive.
- If you are unsure whether something is a neutral OS or utility surface, choose productive.
- Reply with ONLY one word: productive, non-productive, or entertainment.

Item to classify: `;

function normalizeKey(raw: string): string {
  let k = (raw || "").toLowerCase().trim();
  if (k.startsWith("www.")) k = k.slice(4);
  return k;
}

function parseCategory(text: string): string | null {
  const t = (text || "").toLowerCase();
  for (const c of VALID) if (t.includes(c)) return c;
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const device = await deviceFromApiKey(apiKeyFromRequest(req));
    if (!device) {
      return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const key = normalizeKey(body?.key || "");
    const title = typeof body?.title === "string" ? body.title : "";
    if (!key) {
      return NextResponse.json({ error: "Missing 'key'" }, { status: 400 });
    }

    // 1. Global cache hit — no AI call.
    const hit = await queryOne(
      "SELECT category, monitor FROM dominion_classifications WHERE key = ?",
      [key]
    );
    if (hit) {
      await execute(
        "UPDATE dominion_classifications SET hits = hits + 1, updated_at = ? WHERE key = ?",
        [new Date().toISOString(), key]
      );
      return NextResponse.json({
        category: String(hit.category),
        monitor: !!Number(hit.monitor),
        source: "global",
      });
    }

    // 2. Miss — classify once, then store globally for everyone.
    const providerKey = process.env.AI_PROVIDER_KEY;
    if (!providerKey) {
      return NextResponse.json({ error: "AI provider not configured" }, { status: 500 });
    }
    const model = process.env.AI_MODEL || "gemini-flash-lite-latest";

    const desc = title ? `${key} (window title: ${title})` : key;
    const genConfig: any = { maxOutputTokens: 24, temperature: 0.1 };
    // Thinking models (gemini-2.5-flash/-pro) return nothing on a small budget
    // unless thinking is disabled; flash-lite rejects the param, so only send
    // it when explicitly configured for the chosen model.
    if (process.env.AI_THINKING_BUDGET !== undefined) {
      genConfig.thinkingConfig = { thinkingBudget: Number(process.env.AI_THINKING_BUDGET) };
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(providerKey)}`;

    const t0 = Date.now();
    let resp: Response | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        resp = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: PROMPT + desc }] }],
            generationConfig: genConfig,
          }),
        });
      } catch {
        resp = null;
      }
      if (resp && resp.ok) break;
      const transient = !resp || [429, 500, 502, 503, 504].includes(resp.status);
      if (!transient || attempt === 2) break;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }

    if (!resp || !resp.ok) {
      return NextResponse.json({ error: "AI request failed" }, { status: 502 });
    }

    const data: any = await resp.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const tokens = data?.usageMetadata?.totalTokenCount ?? "?";
    const category = parseCategory(text);
    console.log(
      `dominion/classify model=${model} key=${key} -> ${category} (${Date.now() - t0}ms, ${tokens} tok)`
    );

    if (!category) {
      return NextResponse.json({ error: "Unclassifiable" }, { status: 502 });
    }

    const now = new Date().toISOString();
    await execute(
      `INSERT INTO dominion_classifications (key, category, monitor, source, hits, created_at, updated_at)
       VALUES (?, ?, 0, 'ai', 1, ?, ?)
       ON CONFLICT(key) DO UPDATE SET hits = hits + 1, updated_at = excluded.updated_at`,
      [key, category, now, now]
    );

    return NextResponse.json({ category, monitor: false, source: "ai" });
  } catch (err: any) {
    console.error("dominion/classify error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
