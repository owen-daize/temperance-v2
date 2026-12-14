import { NextRequest } from "next/server";

/**
 * Chrome extension auto-update manifest.
 *
 * Chromium browsers (Chrome/Brave/Edge/Opera) periodically fetch this URL,
 * compare the `version` attribute against the locally-installed extension's
 * version, and if newer, download and install the `.crx` linked here.
 *
 * The `appid` MUST match the extension's ID as derived from its public key.
 *
 * Docs: https://developer.chrome.com/docs/apps/autoupdate
 */

// Keep in sync with extension/manifest.json `version`
const EXTENSION_VERSION = "1.0.0";
const EXTENSION_APPID = "jbmcjiaikinanoifebogbabaanccipkl";
const CRX_URL = "https://temperance-app.vercel.app/api/extension/download.crx";

export async function GET(_req: NextRequest) {
  const xml = `<?xml version='1.0' encoding='UTF-8'?>
<gupdate xmlns='http://www.google.com/update2/response' protocol='2.0'>
  <app appid='${EXTENSION_APPID}'>
    <updatecheck codebase='${CRX_URL}' version='${EXTENSION_VERSION}' />
  </app>
</gupdate>`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      // Chromium caches the update manifest briefly; 1 hour is a reasonable
      // compromise between rollout speed and request volume.
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  });
}
