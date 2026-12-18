import { NextRequest, NextResponse } from "next/server";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
import { apiKeyFromRequest, deviceFromApiKey, getCurrentUser, getMonitoredUsers } from "@/lib/auth";
import { queryAll, queryOne, execute } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import { runOnboardingAudit } from "@/lib/ai-review";
import { dispatchImmediatePartnerAlert } from "@/lib/notify";

/**
 * GET /api/v2/audit?viewUser=<id>
 * Returns the latest onboarding circumvention readiness audit per device.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const viewUser = searchParams.get("viewUser") ? Number(searchParams.get("viewUser")) : null;

    let targetUserId = user.id;
    if (user.role === "partner") {
      const monitored = await getMonitoredUsers(user.id);
      const legacy = await queryAll("SELECT id, email FROM users WHERE partner_id = ?", [user.id]);
      for (const r of legacy) {
        const id = Number(r.id);
        if (!monitored.some((m) => m.id === id)) monitored.push({ id, email: String(r.email) });
      }
      if (monitored.length === 0) return NextResponse.json({ audits: [] });
      targetUserId =
        viewUser && monitored.some((m) => m.id === viewUser) ? viewUser : monitored[0].id;
    }

    const rows = await queryAll(
      `SELECT a.*, d.name as device_name
       FROM onboarding_audits a
       JOIN devices d ON d.id = a.device_id
       WHERE a.user_id = ?
       ORDER BY a.created_at DESC
       LIMIT 20`,
      [targetUserId]
    );

    const audits = rows.map((r) => {
      let data: any = {};
      let resolved: Record<string, any> = {};
      try {
        data = JSON.parse(decrypt(String(r.audit_json || "{}")));
      } catch {
        data = {};
      }
      try {
        resolved = JSON.parse(String(r.resolved_items || "{}"));
      } catch {
        resolved = {};
      }
      return {
        id: Number(r.id),
        device_id: Number(r.device_id),
        device_name: String(r.device_name || "Device"),
        platform: String(r.platform || "unknown"),
        data,
        resolved_items: resolved,
        created_at: String(r.created_at),
      };
    });

    return NextResponse.json({ audits });
  } catch (err: any) {
    console.error("GET /api/v2/audit error:", err);
    return NextResponse.json({ error: err?.message || "Failed" }, { status: 500 });
  }
}

/**
 * POST /api/v2/audit
 * Called by Desktop or Android on first-time setup (or on demand) with a read-only
 * inventory of potential circumvention surfaces. Runs AI readiness analysis and saves it.
 */
export async function POST(req: NextRequest) {
  try {
    const apiKey = apiKeyFromRequest(req);
    const device = await deviceFromApiKey(apiKey);
    if (!device) {
      return NextResponse.json({ error: "Invalid or missing device API key" }, { status: 401 });
    }

    const body = await req.json();
    const platform = String(body?.platform || "unknown");
    const inventory = body?.inventory;
    if (!inventory || typeof inventory !== "object") {
      return NextResponse.json({ error: "inventory object is required" }, { status: 400 });
    }

    const result = await runOnboardingAudit(device.user_id, device.id, platform, inventory);
    return NextResponse.json({ ok: true, ...result });
  } catch (err: any) {
    console.error("POST /api/v2/audit error:", err);
    return NextResponse.json({ error: err?.message || "Audit failed" }, { status: 500 });
  }
}

/**
 * PATCH /api/v2/audit
 * Marks a specific finding in an onboarding audit as resolved/unresolved.
 * Body: { audit_id: number, finding_id: string, resolved: boolean, note?: string }
 */
export async function PATCH(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

    const body = await req.json();
    const auditId = Number(body?.audit_id || 0);
    const findingId = String(body?.finding_id || "");
    const resolved = Boolean(body?.resolved);
    const note = typeof body?.note === "string" ? body.note.slice(0, 300) : "";

    const row = await queryOne("SELECT * FROM onboarding_audits WHERE id = ?", [auditId]);
    if (!row) return NextResponse.json({ error: "Audit not found" }, { status: 404 });

    const ownerId = Number(row.user_id);
    let allowed = ownerId === user.id;
    if (!allowed) {
      const monitored = await getMonitoredUsers(user.id);
      const legacy = await queryAll("SELECT id FROM users WHERE partner_id = ?", [user.id]);
      allowed =
        monitored.some((m) => m.id === ownerId) ||
        legacy.some((r) => Number(r.id) === ownerId);
    }
    if (!allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    let current: Record<string, any> = {};
    try {
      current = JSON.parse(String(row.resolved_items || "{}"));
    } catch {
      current = {};
    }

    current[findingId] = {
      resolved,
      note,
      by: user.email,
      at: new Date().toISOString(),
    };

    await execute("UPDATE onboarding_audits SET resolved_items = ? WHERE id = ?", [
      JSON.stringify(current),
      auditId,
    ]);

    // If the monitored user resolved a medium/high readiness finding, notify their partner
    if (ownerId === user.id && resolved) {
      let findingTitle = findingId;
      let severity = "medium";
      try {
        const auditData = JSON.parse(decrypt(String(row.audit_json || "{}")));
        const match = Array.isArray(auditData?.findings)
          ? auditData.findings.find((f: any) => String(f?.id) === findingId)
          : null;
        if (match) {
          findingTitle = String(match.title || findingId);
          severity = String(match.severity || "medium");
        }
      } catch {
        /* ignore */
      }
      if (severity === "high" || severity === "medium") {
        await dispatchImmediatePartnerAlert(user.id, {
          subject: `${user.email} marked an audit risk as resolved`,
          headline: `Audit Finding Marked Resolved: ${findingTitle}`,
          detail: `${user.email} marked the ${severity}-severity device audit item "${findingTitle}" as resolved${note ? ` (note: "${note}")` : ""}.`,
          severity: severity === "high" ? "high" : "info",
          mandatory: severity === "high",
        });
      }
    }

    return NextResponse.json({ ok: true, resolved_items: current });
  } catch (err: any) {
    console.error("PATCH /api/v2/audit error:", err);
    return NextResponse.json({ error: err?.message || "Failed" }, { status: 500 });
  }
}
