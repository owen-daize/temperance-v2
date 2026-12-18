import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const RELEASE_APK_URL =
  "https://github.com/owen-daize/temperance-v2/releases/latest/download/temperance-v2.apk";

/**
 * GET /api/updates/android/download
 * Redirects Android OTA updater fallback requests to the latest GitHub Release APK.
 */
export async function GET() {
  return NextResponse.redirect(RELEASE_APK_URL, 302);
}
