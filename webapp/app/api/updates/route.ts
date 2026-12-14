import { NextRequest, NextResponse } from "next/server";
import { queryOne, queryAll, execute, ensureDb } from "@/lib/db";

/**
 * GET /api/updates — check for latest version.
 * Query params: ?current_version=1.0.0
 * Auth: device API key via x-api-key header.
 */
export async function GET(req: NextRequest) {
  try {
    const apiKey = req.headers.get("x-api-key");
    if (!apiKey) {
      return NextResponse.json({ error: "Missing API key" }, { status: 401 });
    }

    await ensureDb();
    const device = await queryOne("SELECT id FROM devices WHERE api_key = ?", [apiKey]);
    if (!device) {
      return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
    }

    const currentVersion = req.nextUrl.searchParams.get("current_version") || "0.0.0";

    const latest = await queryOne(
      "SELECT id, version, changelog, package_size, published_at FROM updates ORDER BY id DESC LIMIT 1"
    );

    if (!latest) {
      return NextResponse.json({ update_available: false, current_version: currentVersion });
    }

    const updateAvailable = compareVersions(String(latest.version), currentVersion) > 0;

    return NextResponse.json({
      update_available: updateAvailable,
      current_version: currentVersion,
      latest_version: String(latest.version),
      changelog: latest.changelog ? String(latest.changelog) : null,
      package_size: Number(latest.package_size),
      published_at: String(latest.published_at),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

/**
 * POST /api/updates — publish a new version.
 * Body: { version, changelog?, package_b64 }
 * Auth: must be an admin user (role = 'admin'), authenticated via x-api-key.
 */
export async function POST(req: NextRequest) {
  try {
    const apiKey = req.headers.get("x-api-key");
    if (!apiKey) {
      return NextResponse.json({ error: "Missing API key" }, { status: 401 });
    }

    await ensureDb();
    const device = await queryOne("SELECT id, user_id FROM devices WHERE api_key = ?", [apiKey]);
    if (!device) {
      return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
    }

    // Only admins can publish updates
    const user = await queryOne("SELECT id, role FROM users WHERE id = ?", [device.user_id]);
    if (!user || String(user.role) !== "admin") {
      return NextResponse.json({ error: "Admin access required" }, { status: 403 });
    }

    const { version, changelog, package_b64, app_type } = await req.json();

    if (!version || !package_b64) {
      return NextResponse.json({ error: "version and package_b64 are required" }, { status: 400 });
    }

    const appType = app_type === "dominion" ? "dominion" : "temperance";
    const packageSize = Math.round((package_b64.length * 3) / 4);

    await execute(
      `INSERT INTO updates (version, changelog, package_b64, package_size, published_at, published_by, app_type)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [version, changelog || null, package_b64, packageSize, new Date().toISOString(), user.id, appType]
    );

    return NextResponse.json({
      ok: true,
      version,
      package_size: packageSize,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const na = pa[i] || 0;
    const nb = pb[i] || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}
