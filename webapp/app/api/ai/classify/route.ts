import { NextRequest, NextResponse } from "next/server";
import { queryOne, execute } from "@/lib/db";

/**
 * Dev-managed AI proxy — the desktop daemon POSTs a classification request here
 * and the server calls the AI provider using a key held ONLY in server env
 * (AI_PROVIDER_KEY). The provider key never lives on the client device.
 *
 * Authenticated via the device API key (x-api-key), same as /api/sync.
 *
 * Request:  { system_prompt: string, content: string }
 * Response: 200 { text: string }  |  4xx/5xx { error: string }
 */
export async function POST(req: NextRequest) {
  try {
    // --- Device authentication -------------------------------------------
    const apiKey = req.headers.get("x-api-key");
    if (!apiKey) {
      return NextResponse.json({ error: "Missing API key" }, { status: 401 });
    }

    const device = await queryOne("SELECT id, user_id FROM devices WHERE api_key = ?", [apiKey]);
    if (!device) {
      return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
    }

    // Update last seen (best-effort — non-critical)
    try {
      await execute("UPDATE devices SET last_seen = ? WHERE id = ?", [
        new Date().toISOString(),
        Number(device.id),
      ]);
    } catch (e) {
      console.warn("classify: last_seen update failed:", e);
    }

    // --- Parse request body ----------------------------------------------
    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Malformed JSON body" }, { status: 400 });
    }

    const systemPrompt = typeof body?.system_prompt === "string" ? body.system_prompt : "";
    const content = typeof body?.content === "string" ? body.content : "";
    // Optional base64-encoded PNG screenshots for vision (NSFW) classification.
    const images: string[] = Array.isArray(body?.images)
      ? body.images.filter((s: any) => typeof s === "string" && s.length > 0)
      : [];
    if (!content && images.length === 0) {
      return NextResponse.json({ error: "Missing 'content' or 'images'" }, { status: 400 });
    }

    // --- Dev provider config (server env only) ---------------------------
    const provider = (process.env.AI_PROVIDER || "gemini").toLowerCase();
    const hasImages = images.length > 0;
    // Text classification uses cheap flash-lite; vision (NSFW screenshots) keeps
    // a stronger model for detection quality. This is the main cost lever —
    // flash-lite text calls are ~100x cheaper than thinking-mode flash.
    const model = hasImages
      ? process.env.AI_VISION_MODEL || "gemini-2.5-flash"
      : process.env.AI_MODEL || "gemini-flash-lite-latest";
    const providerKey = process.env.AI_PROVIDER_KEY;

    if (!providerKey) {
      return NextResponse.json({ error: "AI provider not configured" }, { status: 500 });
    }

    if (provider !== "gemini") {
      return NextResponse.json(
        { error: `Unsupported AI provider: ${provider}` },
        { status: 500 }
      );
    }

    // --- Call Gemini server-side -----------------------------------------
    // Match the client's prompt shape: system_prompt and content are combined
    // into a single user turn ("{system}\n\n{content}"), as ai_provider.py does.
    const fullPrompt = systemPrompt ? `${systemPrompt}\n\n${content}` : content;

    const parts: any[] = [];
    if (fullPrompt) parts.push({ text: fullPrompt });
    for (const b64 of images) {
      // Accept a raw base64 string or a data: URL.
      const dataPart = b64.includes(",") ? b64.slice(b64.indexOf(",") + 1) : b64;
      parts.push({ inline_data: { mime_type: "image/png", data: dataPart } });
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(providerKey)}`;

    // Disable Gemini's own safety filter so it never REFUSES to classify explicit
    // content — this is a content-moderation use case, we want the verdict (the
    // prompt itself decides what to flag), not a refusal.
    const requestBody = JSON.stringify({
      contents: [{ role: "user", parts }],
      safetySettings: [
        { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
        { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
        { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
        { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
      ],
    });

    // Retry transient overloads ("high demand" 503 / 429 / 5xx) with backoff —
    // the flash models return these occasionally even on paid tiers.
    let gemResp: Response | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        gemResp = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: requestBody,
        });
      } catch {
        gemResp = null; // network error — retry
      }
      if (gemResp && gemResp.ok) break;
      const transient = !gemResp || [429, 500, 502, 503, 504].includes(gemResp.status);
      if (!transient || attempt === 2) break;
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1))); // 0.5s, then 1s
    }

    if (!gemResp || !gemResp.ok) {
      let detail = gemResp ? `HTTP ${gemResp.status}` : "network error";
      try {
        if (gemResp) {
          const errBody = await gemResp.json();
          if (errBody?.error?.message) detail = errBody.error.message;
        }
      } catch {
        /* non-JSON error body */
      }
      return NextResponse.json(
        { error: `Provider error: ${detail}` },
        { status: 502 }
      );
    }

    const data = await gemResp.json();

    // A Gemini safety refusal is itself the NSFW signal — the client treats
    // safety_blocked as "block". Detect it from promptFeedback / finishReason.
    let safetyBlocked = false;
    try {
      const br = data?.promptFeedback?.blockReason;
      const fr = data?.candidates?.[0]?.finishReason;
      if (br === "SAFETY" || br === "PROHIBITED_CONTENT" || fr === "SAFETY") {
        safetyBlocked = true;
      }
    } catch {
      /* ignore */
    }

    // Extract text from the first candidate's parts.
    let text = "";
    try {
      const respParts = data?.candidates?.[0]?.content?.parts;
      if (Array.isArray(respParts)) {
        text = respParts
          .map((p: any) => (typeof p?.text === "string" ? p.text : ""))
          .join("")
          .trim();
      }
    } catch (e) {
      console.warn("classify: response parse issue:", e);
    }

    // Cost/usage telemetry — lets us watch flash-lite vs a pricier model and
    // keep an eye on the daily spend target.
    try {
      const u = data?.usageMetadata || {};
      console.log(
        `ai/classify kind=${hasImages ? "vision" : "text"} model=${model} ` +
          `promptTok=${u.promptTokenCount ?? "?"} outTok=${u.candidatesTokenCount ?? "?"} ` +
          `totalTok=${u.totalTokenCount ?? "?"}`
      );
    } catch {
      /* ignore */
    }

    return NextResponse.json({ text, safety_blocked: safetyBlocked });
  } catch (err: any) {
    console.error("Classify error:", err);
    return NextResponse.json({ error: err?.message || "Classification failed" }, { status: 500 });
  }
}
