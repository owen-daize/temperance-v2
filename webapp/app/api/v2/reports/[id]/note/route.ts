import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, getMonitoredUsers } from "@/lib/auth";
import { queryAll, queryOne, execute } from "@/lib/db";
import { encrypt } from "@/lib/crypto";

/**
 * POST /api/v2/reports/[id]/note
 *
 * Adds a note on a specific item inside a daily report:
 *   - User can add `user_context` (an honest explanation / reflection for their partner).
 *   - Partner can add `partner_discussed` OR `partner_approved_exception`.
 *   - When partner chooses `partner_approved_exception` ("Reviewed & Teach AI"),
 *     we ALSO create an active `approved_exception` rule in `ai_context_rules` so
 *     future daily AI reviews understand that legitimate use case automatically!
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { id } = await context.params;
    const reportId = Number(id);
    if (!reportId) {
      return NextResponse.json({ error: "Invalid report id" }, { status: 400 });
    }

    const reportRow = await queryOne(
      "SELECT id, user_id FROM daily_reports WHERE id = ?",
      [reportId]
    );
    if (!reportRow) {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }

    const reportOwnerId = Number(reportRow.user_id);
    const isOwner = reportOwnerId === user.id;

    // Check partner authorization if not the report owner
    let isAuthorizedPartner = false;
    if (!isOwner) {
      const monitored = await getMonitoredUsers(user.id);
      const legacy = await queryAll("SELECT id FROM users WHERE partner_id = ?", [user.id]);
      isAuthorizedPartner =
        monitored.some((m) => m.id === reportOwnerId) ||
        legacy.some((r) => Number(r.id) === reportOwnerId);
    }

    if (!isOwner && !isAuthorizedPartner) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();
    const itemId = String(body?.item_id || "").slice(0, 64);
    const noteType = String(body?.note_type || "");
    const noteText = String(body?.note_text || "").trim().slice(0, 1000);
    const ruleTitle = String(body?.rule_title || "").trim().slice(0, 160);

    if (!itemId || !noteText) {
      return NextResponse.json({ error: "item_id and note_text are required" }, { status: 400 });
    }

    if (!["user_context", "partner_discussed", "partner_approved_exception"].includes(noteType)) {
      return NextResponse.json({ error: "Invalid note_type" }, { status: 400 });
    }

    // Only an authorized partner can teach the AI an approved exception
    if (noteType === "partner_approved_exception" && !isAuthorizedPartner) {
      return NextResponse.json(
        { error: "Only the accountability partner can add approved AI exceptions" },
        { status: 403 }
      );
    }

    const authorRole = isAuthorizedPartner ? "partner" : "user";
    const now = new Date().toISOString();

    await execute(
      `INSERT INTO report_item_notes (report_id, item_id, author_id, author_role, note_type, note_text, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [reportId, itemId, user.id, authorRole, noteType, encrypt(noteText), now]
    );

    let createdRuleId: number | null = null;
    if (noteType === "partner_approved_exception") {
      const title = ruleTitle || `Partner-Cleared Exception (${itemId})`;
      await execute(
        `INSERT INTO ai_context_rules (
           user_id, rule_type, title, instruction, created_by, created_by_role,
           source_report_id, active, created_at, updated_at
         ) VALUES (?, 'approved_exception', ?, ?, ?, 'partner', ?, 1, ?, ?)`,
        [
          reportOwnerId,
          encrypt(title),
          encrypt(noteText),
          user.id,
          reportId,
          now,
          now,
        ]
      );
      const r = await queryOne(
        "SELECT id FROM ai_context_rules WHERE user_id = ? ORDER BY id DESC LIMIT 1",
        [reportOwnerId]
      );
      createdRuleId = r ? Number(r.id) : null;
    }

    return NextResponse.json({
      ok: true,
      note_type: noteType,
      created_rule_id: createdRuleId,
    });
  } catch (err: any) {
    console.error("POST /api/v2/reports/[id]/note error:", err);
    return NextResponse.json({ error: err?.message || "Failed" }, { status: 500 });
  }
}
