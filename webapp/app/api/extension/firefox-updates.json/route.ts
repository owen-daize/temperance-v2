import { NextRequest } from "next/server";

/**
 * Firefox extension auto-update manifest.
 *
 * Firefox periodically fetches this JSON and, if a newer version is listed,
 * downloads the `update_link` XPI and installs it silently. Referenced via
 * `browser_specific_settings.gecko.update_url` in the Firefox manifest.
 *
 * Docs: https://extensionworkshop.com/documentation/manage/updating-your-extension/
 */

// Keep in sync with extension-firefox/manifest.json `version`
const EXTENSION_VERSION = "1.0.0";
const EXTENSION_ID = "smartwatch@temperance.local";
const XPI_URL = "https://temperance-app.vercel.app/api/extension/download.xpi";

export async function GET(_req: NextRequest) {
  const body = {
    addons: {
      [EXTENSION_ID]: {
        updates: [
          {
            version: EXTENSION_VERSION,
            update_link: XPI_URL,
          },
        ],
      },
    },
  };

  return new Response(JSON.stringify(body), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  });
}
