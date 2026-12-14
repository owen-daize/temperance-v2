import { NextRequest, NextResponse } from "next/server";
import { apiKeyFromRequest, deviceFromApiKey, getCurrentUser } from "@/lib/auth";
import { execute, queryOne } from "@/lib/db";
import { encrypt } from "@/lib/crypto";
import { dispatchImmediatePartnerAlert } from "@/lib/notify";

/**
 * POST /api/v2/logging-state
 *
 * Allows a user to voluntarily stop or resume logging (or lets the daemon report
 * an unclean kill / tampering / unlogged browser circumvention event).
 *
 * Stopping logging or reporting tampering IMMEDIATELY alerts the partner via
 * Push and/or Email AND records an integrity_event so it appears in the daily report.
 *
 * Auth: either device API key (`x-api-key`) OR logged-in web session (with `device_id`).
 *
 * Body:
 *   {
 *     action: "stop_by_user" | "resume" | "tamper_alert" | "unlogged_browser",
 *     device_id?: number,   // required when called from web session
 *     reason?: string
 *   }
 */
export async function POST(req: NextRequest) {
  try {
    // Authenticate BEFORE inspecting body fields
    const apiKey = apiKeyFromRequest(req);
    const devAuth = await deviceFromApiKey(apiKey);
    const sessionUser = devAuth ? null : await getCurrentUser();
    if (!devAuth && !sessionUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const action = String(body?.action || "");
    const reason = typeof body?.reason === "string" ? body.reason.slice(0, 400) : "";

    if (!["stop_by_user", "resume", "tamper_alert", "unlogged_browser"].includes(action)) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    let deviceId: number;
    let userId: number;

    if (devAuth) {
      deviceId = devAuth.id;
      userId = devAuth.user_id;
    } else {
      const reqDeviceId = Number(body?.device_id || 0);
      const owned = await queryOne(
        "SELECT id, user_id FROM devices WHERE id = ? AND user_id = ?",
        [reqDeviceId, sessionUser!.id]
      );
      if (!owned) {
        return NextResponse.json({ error: "Device not found" }, { status: 404 });
      }
      deviceId = Number(owned.id);
      userId = Number(owned.user_id);
    }

    const deviceRow = await queryOne("SELECT name, platform FROM devices WHERE id = ?", [deviceId]);
    const userRow = await queryOne("SELECT email FROM users WHERE id = ?", [userId]);
    const deviceName = String(deviceRow?.name || "Unknown Device");
    const userEmail = String(userRow?.email || "Your accountability partner");
    const now = new Date().toISOString();

    if (action === "stop_by_user") {
      await execute(
        "UPDATE devices SET logging_status = 'stopped_by_user', logging_stopped_at = ?, last_seen = ? WHERE id = ?",
        [now, now, deviceId]
      );
      await execute(
        `INSERT INTO activity_events (user_id, device_id, timestamp, event_type, app_name, title, snippet, created_at)
         VALUES (?, ?, ?, 'integrity_event', 'temperance', ?, ?, ?)`,
        [
          userId,
          deviceId,
          now,
          encrypt("User voluntarily ended logging"),
          encrypt(reason || "Logging was stopped by the user."),
          now,
        ]
      );
      await dispatchImmediatePartnerAlert(userId, {
        subject: `${userEmail} stopped logging on ${deviceName}`,
        headline: `Logging Stopped on ${deviceName}`,
        detail: `${userEmail} voluntarily ended Temperance activity logging on ${deviceName}.${
          reason ? ` Stated reason: "${reason}"` : ""
        } Activity on this device is not currently being logged until resumed.`,
        severity: "high",
        mandatory: true,
        notifyUserToo: false,
      });
    } else if (action === "resume") {
      await execute(
        "UPDATE devices SET logging_status = 'active', logging_stopped_at = NULL, last_seen = ? WHERE id = ?",
        [now, deviceId]
      );
      await execute(
        `INSERT INTO activity_events (user_id, device_id, timestamp, event_type, app_name, title, snippet, created_at)
         VALUES (?, ?, ?, 'integrity_event', 'temperance', ?, ?, ?)`,
        [
          userId,
          deviceId,
          now,
          encrypt("User resumed logging"),
          encrypt("Temperance logging resumed."),
          now,
        ]
      );
      await dispatchImmediatePartnerAlert(userId, {
        subject: `${userEmail} resumed logging on ${deviceName}`,
        headline: `Logging Resumed on ${deviceName}`,
        detail: `${userEmail} has re-enabled Temperance activity logging on ${deviceName}.`,
        severity: "info",
        mandatory: false,
      });
    } else if (action === "tamper_alert") {
      await execute(
        `INSERT INTO activity_events (user_id, device_id, timestamp, event_type, app_name, title, snippet, created_at)
         VALUES (?, ?, ?, 'integrity_event', 'temperance', ?, ?, ?)`,
        [
          userId,
          deviceId,
          now,
          encrypt("Service tampering or unclean termination detected"),
          encrypt(reason || "The Temperance logger was forcibly terminated or modified."),
          now,
        ]
      );
      await dispatchImmediatePartnerAlert(userId, {
        subject: `Integrity alert on ${deviceName}`,
        headline: `Logger Tampering Detected (${deviceName})`,
        detail: `${reason || "The Temperance logger was forcibly terminated or disabled unexpectedly on this device."} Consider checking in with ${userEmail}.`,
        severity: "high",
        mandatory: true,
      });
    } else if (action === "unlogged_browser") {
      await execute(
        `INSERT INTO activity_events (user_id, device_id, timestamp, event_type, app_name, title, snippet, created_at)
         VALUES (?, ?, ?, 'integrity_event', 'browser-enforcer', ?, ?, ?)`,
        [
          userId,
          deviceId,
          now,
          encrypt("Unlogged browser opened"),
          encrypt(reason || "A browser was opened without the Temperance logging extension."),
          now,
        ]
      );
    }

    return NextResponse.json({ ok: true, action, device: deviceName });
  } catch (err: any) {
    console.error("POST /api/v2/logging-state error:", err);
    return NextResponse.json({ error: err?.message || "Failed" }, { status: 500 });
  }
}
