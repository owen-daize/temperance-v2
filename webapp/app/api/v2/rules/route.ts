import { NextRequest, NextResponse } from "next/server";
export const dynamic = "force-dynamic";
import { getCurrentUser, getMonitoredUsers } from "@/lib/auth";
import { queryAll, queryOne, execute } from "@/lib/db";
import { encrypt, decrypt } from "@/lib/crypto";
import { dispatchImmediatePartnerAlert } from "@/lib/notify";

async function resolveScope(user: { id: number; role: string }, viewUser?: number | null) {
  if (user.role !== "partner") {
    return { targetUserId: user.id, isPartner: false };
  }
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
 * GET /api/v2/rules?viewUser=<id>
 * Lists all active AI context rules (Custom Watch-Outs, Partner-Approved Exceptions, General Context).
 */
export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const viewUser = searchParams.get("viewUser") ? Number(searchParams.get("viewUser")) : null;
    const { targetUserId } = await resolveScope(user, viewUser);
    if (!targetUserId) return NextResponse.json({ rules: [] });

    const rows = await queryAll(
      `SELECT r.*, u.email as author_email
       FROM ai_context_rules r
       LEFT JOIN users u ON u.id = r.created_by
       WHERE r.user_id = ? AND r.active = 1
       ORDER BY r.rule_type, r.created_at DESC`,
      [targetUserId]
    );

    const rules = rows.map((r) => ({
      id: Number(r.id),
      rule_type: String(r.rule_type),
      title: decrypt(String(r.title || "")),
      instruction: decrypt(String(r.instruction || "")),
      created_by_role: String(r.created_by_role || "user"),
      author_email: String(r.author_email || ""),
      source_report_id: r.source_report_id ? Number(r.source_report_id) : null,
      created_at: String(r.created_at),
    }));

    return NextResponse.json({ rules });
  } catch (err: any) {
    console.error("GET /api/v2/rules error:", err);
    return NextResponse.json({ error: err?.message || "Failed" }, { status: 500 });
  }
}

/**
 * POST /api/v2/rules
 * Adds a custom AI watch-out rule (user or partner) OR a partner-approved exception (partner ONLY).
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

    const body = await req.json();
    const viewUser = body?.target_user_id ? Number(body.target_user_id) : null;
    const { targetUserId, isPartner } = await resolveScope(user, viewUser);
    if (!targetUserId) {
      return NextResponse.json({ error: "No monitored user linked" }, { status: 400 });
    }

    const ruleType = String(body?.rule_type || "watch_out");
    const title = String(body?.title || "").trim().slice(0, 160);
    const instruction = String(body?.instruction || "").trim().slice(0, 1000);

    if (!["watch_out", "approved_exception", "general_context"].includes(ruleType)) {
      return NextResponse.json({ error: "Invalid rule_type" }, { status: 400 });
    }
    if (!title || !instruction) {
      return NextResponse.json({ error: "title and instruction are required" }, { status: 400 });
    }

    // Only a partner can create an approved_exception (prevents user self-whitelisting)
    if (ruleType === "approved_exception" && !isPartner) {
      return NextResponse.json(
        { error: "Only your accountability partner can add approved AI exceptions." },
        { status: 403 }
      );
    }

    const now = new Date().toISOString();
    await execute(
      `INSERT INTO ai_context_rules (
         user_id, rule_type, title, instruction, created_by, created_by_role, active, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [
        targetUserId,
        ruleType,
        encrypt(title),
        encrypt(instruction),
        user.id,
        isPartner ? "partner" : "user",
        now,
        now,
      ]
    );

    // Alert partner transparently whenever a monitored user adds a general_context AI instruction
    if (!isPartner && ruleType === "general_context") {
      await dispatchImmediatePartnerAlert(user.id, {
        subject: `${user.email} added an AI general context rule`,
        headline: `New AI Context Rule: ${title}`,
        detail: `${user.email} added a general context instruction to their daily AI review prompt: "${instruction.slice(0, 260)}"`,
        severity: "high",
        mandatory: true,
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("POST /api/v2/rules error:", err);
    return NextResponse.json({ error: err?.message || "Failed" }, { status: 500 });
  }
}

/**
 * DELETE /api/v2/rules?id=<ruleId>
 * Deactivates a rule. If a user removes a custom watch-out, their partner is notified.
 */
export async function DELETE(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const ruleId = Number(searchParams.get("id") || 0);
    if (!ruleId) return NextResponse.json({ error: "Missing id" }, { status: 400 });

    const rule = await queryOne("SELECT * FROM ai_context_rules WHERE id = ?", [ruleId]);
    if (!rule) return NextResponse.json({ error: "Rule not found" }, { status: 404 });

    const ownerId = Number(rule.user_id);
    const isOwner = ownerId === user.id;

    let isPartner = false;
    if (!isOwner) {
      const monitored = await getMonitoredUsers(user.id);
      const legacy = await queryAll("SELECT id FROM users WHERE partner_id = ?", [user.id]);
      isPartner =
        monitored.some((m) => m.id === ownerId) ||
        legacy.some((r) => Number(r.id) === ownerId);
    }
    if (!isOwner && !isPartner) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Prevent user from deleting a partner-created watch_out without partner action
    if (isOwner && String(rule.created_by_role) === "partner" && String(rule.rule_type) === "watch_out") {
      return NextResponse.json(
        { error: "Watch-out rules created by your partner must be removed by your partner." },
        { status: 403 }
      );
    }

    await execute("UPDATE ai_context_rules SET active = 0, updated_at = ? WHERE id = ?", [
      new Date().toISOString(),
      ruleId,
    ]);

    // Notify partner if user removed a watch_out or general_context rule
    if (isOwner && (String(rule.rule_type) === "watch_out" || String(rule.rule_type) === "general_context")) {
      const title = decrypt(String(rule.title || ""));
      const isWatchOut = String(rule.rule_type) === "watch_out";
      await dispatchImmediatePartnerAlert(user.id, {
        subject: isWatchOut
          ? `${user.email} removed a custom watch-out rule`
          : `${user.email} removed an AI context rule`,
        headline: isWatchOut ? "Custom Watch-Out Removed" : "AI Context Rule Removed",
        detail: `${user.email} removed the ${isWatchOut ? "custom AI watch-out" : "AI general context"} rule "${title}".`,
        severity: isWatchOut ? "high" : "info",
        mandatory: true,
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("DELETE /api/v2/rules error:", err);
    return NextResponse.json({ error: err?.message || "Failed" }, { status: 500 });
  }
}
