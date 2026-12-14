import { NextRequest, NextResponse } from "next/server";
import { queryOne, ensureDb } from "@/lib/db";

/**
 * GET /api/updates/download — download the latest update package.
 * Returns the raw tar.gz binary.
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

    const latest = await queryOne(
      "SELECT version, package_b64 FROM updates ORDER BY id DESC LIMIT 1"
    );

    if (!latest || !latest.package_b64) {
      return NextResponse.json({ error: "No updates available" }, { status: 404 });
    }

    const buffer = Buffer.from(String(latest.package_b64), "base64");

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/gzip",
        "Content-Disposition": `attachment; filename="temperance-${latest.version}.tar.gz"`,
        "X-Version": String(latest.version),
      },
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
