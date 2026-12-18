import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, verifyPassword } from "@/lib/auth";
import { queryOne, execute } from "@/lib/db";
import { dispatchImmediatePartnerAlert, getLinkedPartners } from "@/lib/notify";
import { cookies } from "next/headers";

/**
 * Delete the authenticated user's account.
 *
 * - Requires password confirmation
 * - If user has a partner, unlinks the partnership and sends an alert
 *   email to the partner
 * - Deletes all related data: devices, device_access, push_subscriptions,
 *   synced_settings, activity_sync, block_sync, search_queries,
 *   weekly_summaries, daily_scores, whitelist_sync, ai_app_classifications,
 *   partner_invites, approval_requests, email_verification_tokens,
 *   password_reset_tokens, maintenance_windows
 * - Finally deletes the user row and clears the session
 */
export async function DELETE(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { password } = await req.json();

    if (!password) {
      return NextResponse.json({ error: "Password required for account deletion" }, { status: 400 });
    }

    // Verify password
    const fullUser = await queryOne("SELECT password_hash, email, partner_id FROM users WHERE id = ?", [user.id]);
    if (!fullUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const valid = await verifyPassword(password, String(fullUser.password_hash));
    if (!valid) {
      return NextResponse.json({ error: "Incorrect password" }, { status: 403 });
    }

    const userEmail = String(fullUser.email);
    const linkedPartners = await getLinkedPartners(user.id);

    // Notify ALL linked accountability partners (partner_links + legacy partner_id, email + push)
    // BEFORE deleting partner_links rows.
    if (linkedPartners.length > 0) {
      try {
        await dispatchImmediatePartnerAlert(user.id, {
          subject: `Temperance: ${userEmail} deleted their account`,
          headline: `Account Deleted (${userEmail})`,
          detail: `${userEmail} permanently deleted their Temperance account. All device logging and accountability reports for this account have ended.`,
          severity: "high",
          mandatory: true,
        });
      } catch (notifyErr) {
        console.error("Failed to send partner account-deletion alert:", notifyErr);
      }

      for (const p of linkedPartners) {
        await execute("UPDATE users SET partner_id = NULL WHERE id = ? AND partner_id = ?", [p.id, user.id]);
        await execute("UPDATE devices SET sync_requested = 1 WHERE user_id = ?", [p.id]);
      }
    }

    // Delete all related data — use device subquery for device-keyed tables
    const deviceSubquery = "(SELECT id FROM devices WHERE user_id = ?)";

    // Device-keyed tables
    await execute(`DELETE FROM device_access WHERE device_id IN ${deviceSubquery}`, [user.id]);
    await execute(`DELETE FROM activity_sync WHERE device_id IN ${deviceSubquery}`, [user.id]);
    await execute(`DELETE FROM block_sync WHERE device_id IN ${deviceSubquery}`, [user.id]);
    await execute(`DELETE FROM search_queries WHERE device_id IN ${deviceSubquery}`, [user.id]);
    await execute(`DELETE FROM weekly_summaries WHERE device_id IN ${deviceSubquery}`, [user.id]);
    await execute(`DELETE FROM whitelist_sync WHERE device_id IN ${deviceSubquery}`, [user.id]);
    await execute(`DELETE FROM ai_app_classifications WHERE device_id IN ${deviceSubquery}`, [user.id]);

    // Temperance v2 tables
    await execute("DELETE FROM report_item_notes WHERE author_id = ?", [user.id]);
    await execute("DELETE FROM activity_events WHERE user_id = ?", [user.id]);
    await execute("DELETE FROM daily_reports WHERE user_id = ?", [user.id]);
    await execute("DELETE FROM ai_context_rules WHERE user_id = ? OR created_by = ?", [user.id, user.id]);
    await execute("DELETE FROM ai_user_settings WHERE user_id = ?", [user.id]);
    await execute("DELETE FROM onboarding_audits WHERE user_id = ?", [user.id]);
    await execute("DELETE FROM app_exemptions WHERE user_id = ? OR created_by = ?", [user.id, user.id]);
    await execute("DELETE FROM partner_links WHERE user_id = ? OR partner_id = ?", [user.id, user.id]);

    // User-keyed tables
    await execute("DELETE FROM synced_settings WHERE user_id = ?", [user.id]);
    await execute("DELETE FROM daily_scores WHERE user_id = ?", [user.id]);
    await execute("DELETE FROM maintenance_windows WHERE created_by = ?", [user.id]);
    await execute("DELETE FROM push_subscriptions WHERE user_id = ?", [user.id]);
    await execute("DELETE FROM device_access WHERE partner_id = ?", [user.id]);
    await execute("DELETE FROM partner_invites WHERE from_user = ? OR to_email = ?", [user.id, userEmail]);
    await execute("DELETE FROM approval_requests WHERE user_id = ? OR partner_id = ?", [user.id, user.id]);
    await execute("DELETE FROM email_verification_tokens WHERE user_id = ?", [user.id]);
    await execute("DELETE FROM password_reset_tokens WHERE user_id = ?", [user.id]);

    // Delete devices
    await execute("DELETE FROM devices WHERE user_id = ?", [user.id]);

    // Finally delete the user
    await execute("DELETE FROM users WHERE id = ?", [user.id]);

    // Clear session cookie
    const cookieStore = await cookies();
    cookieStore.set("temperance-token", "", { maxAge: 0 });

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("Delete account error:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}
