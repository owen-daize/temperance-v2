import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, getPartnerFor, getMonitoredUsers } from "@/lib/auth";
import { queryOne, queryAll, execute } from "@/lib/db";
import { sendRemoteShutdownAlert } from "@/lib/email";

/**
 * Remote shutdown endpoint.
 *
 * Authorization rules:
 *   - Partner can always shut down a device they monitor
 *   - User with no partner can shut down their own devices
 *   - User in moderate mode can shut down their own devices (alerts partner)
 *   - User in strict mode CANNOT shut down their own devices (partner only)
 */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const deviceId = body.deviceId;
  if (!deviceId) {
    return NextResponse.json({ error: "deviceId required" }, { status: 400 });
  }

  // Look up the device
  const device = await queryOne(
    "SELECT id, user_id, name FROM devices WHERE id = ?",
    [deviceId]
  );
  if (!device) {
    return NextResponse.json({ error: "Device not found" }, { status: 404 });
  }

  const deviceOwnerId = Number(device.user_id);
  const deviceName = String(device.name);
  const isOwnDevice = deviceOwnerId === user.id;

  // Get accountability level for this device
  const levelRow = await queryOne(
    "SELECT value FROM synced_settings WHERE device_id = ? AND key = 'accountability_level'",
    [deviceId]
  );
  const level = levelRow ? String(levelRow.value) : "unsafe";

  // Determine if the current user is a partner monitoring this device's owner
  let isPartnerForDevice = false;
  if (!isOwnDevice) {
    // Check partner_links: is the current user a partner for the device owner?
    const link = await queryOne(
      "SELECT id FROM partner_links WHERE user_id = ? AND partner_id = ?",
      [deviceOwnerId, user.id]
    );
    if (link) {
      isPartnerForDevice = true;
    } else {
      // Also check legacy partner_id
      const owner = await queryOne(
        "SELECT partner_id FROM users WHERE id = ?",
        [deviceOwnerId]
      );
      if (owner && Number(owner.partner_id) === user.id) {
        isPartnerForDevice = true;
      }
    }
  }

  // Authorization logic
  if (isPartnerForDevice) {
    // Partner can always shut down devices they monitor
    await execute(
      "UPDATE devices SET shutdown_requested = 1 WHERE id = ?",
      [deviceId]
    );
    return NextResponse.json({
      ok: true,
      message: `Shutdown command sent to ${deviceName}`,
    });
  }

  if (!isOwnDevice) {
    // Check if user is an admin — admins can emergency-shutdown any device
    const adminRow = await queryOne("SELECT role FROM users WHERE id = ?", [user.id]);
    const adminRole = String(adminRow?.role ?? "");
    if (adminRow && (adminRole === "admin" || adminRole === "owner")) {
      await execute(
        "UPDATE devices SET shutdown_requested = 1 WHERE id = ?",
        [deviceId]
      );
      // Notify the device owner
      const owner = await queryOne("SELECT email FROM users WHERE id = ?", [deviceOwnerId]);
      if (owner) {
        try {
          await sendRemoteShutdownAlert(String(owner.email), "admin", deviceName, "admin");
        } catch (e) {
          console.error("Failed to send admin shutdown alert:", e);
        }
      }
      return NextResponse.json({
        ok: true,
        message: `Admin shutdown command sent to ${deviceName}`,
      });
    }

    return NextResponse.json(
      { error: "You do not have access to this device" },
      { status: 403 }
    );
  }

  // It's the user's own device — check partner and mode
  // Find their partner (if any)
  const partnerLink = await queryOne(
    "SELECT partner_id FROM partner_links WHERE user_id = ?",
    [user.id]
  );
  const legacyPartner = await queryOne(
    "SELECT partner_id FROM users WHERE id = ? AND partner_id IS NOT NULL",
    [user.id]
  );
  const partnerId = partnerLink
    ? Number(partnerLink.partner_id)
    : legacyPartner
      ? Number(legacyPartner.partner_id)
      : null;

  if (partnerId && level === "strict") {
    return NextResponse.json(
      {
        error:
          "Cannot remotely shut down in strict mode. Only your accountability partner can do this.",
      },
      { status: 403 }
    );
  }

  // User can shut down — flag the device
  await execute(
    "UPDATE devices SET shutdown_requested = 1 WHERE id = ?",
    [deviceId]
  );

  // Check if user is an admin/owner (developer)
  const selfRoleRow = await queryOne("SELECT role FROM users WHERE id = ?", [user.id]);
  const selfRole = String(selfRoleRow?.role ?? "");
  const isDeveloper = selfRole === "admin" || selfRole === "owner";

  // Developers: always alert partner with circumvention warning
  // Regular users: alert partner only in moderate mode
  const shouldAlert = partnerId && (isDeveloper || level === "moderate");
  if (shouldAlert) {
    try {
      const partnerRow = await queryOne(
        "SELECT email FROM users WHERE id = ?",
        [partnerId]
      );
      if (partnerRow) {
        await sendRemoteShutdownAlert(
          String(partnerRow.email),
          user.email,
          deviceName,
          isDeveloper ? "developer" : "user"
        );
      }
    } catch (e) {
      console.error("Failed to send shutdown alert:", e);
    }
  }

  return NextResponse.json({
    ok: true,
    message: `Shutdown command sent to ${deviceName}`,
    alerted: !!shouldAlert,
  });
}
