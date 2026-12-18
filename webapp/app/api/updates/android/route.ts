import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const LATEST_ANDROID_VERSION = "2.1.0";
const RELEASE_APK_URL =
  "https://github.com/owen-daize/temperance-v2/releases/latest/download/temperance-v2.apk";

/**
 * GET /api/updates/android
 * Fallback metadata endpoint for the Android AppUpdater OTA client.
 */
export async function GET() {
  return NextResponse.json({
    version: LATEST_ANDROID_VERSION,
    download_url: RELEASE_APK_URL,
    notes: "Watchdog resilience, dynamic app-install monitoring, dwell-time fix, and Device Admin v2 alerts.",
  });
}
