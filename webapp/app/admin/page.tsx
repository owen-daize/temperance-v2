import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { queryOne, queryAll } from "@/lib/db";
import { DEFAULT_GEMINI_MODEL } from "@/lib/ai-review";
import AdminClient from "./AdminClient";

export const dynamic = "force-dynamic";

/**
 * Temperance v2 Slim Admin Console — Zero User Content.
 *
 * The server's only role in v2 is bridging Logger -> Daily AI Review -> Alert.
 * Accordingly, this page exposes ONLY aggregate pipeline health and Managed AI
 * plan toggles — never browsing history, activity logs, reports, or remote device controls.
 */
export default async function AdminPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const userRow = await queryOne("SELECT role FROM users WHERE id = ?", [user.id]);
  const role = String(userRow?.role ?? "");
  if (role !== "admin" && role !== "owner") {
    redirect("/dashboard");
  }

  const now = Date.now();
  const dayAgo = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const weekAgoDate = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const todayDate = new Date(now).toISOString().slice(0, 10);

  const [
    userCountRow,
    activeDevicesRow,
    queuedEventsRow,
    reportsTodayRow,
    reportsWeekRow,
    usersRows,
  ] = await Promise.all([
    queryOne("SELECT COUNT(*) as c FROM users"),
    queryOne("SELECT COUNT(*) as c FROM devices WHERE last_seen >= ?", [dayAgo]),
    queryOne("SELECT COUNT(*) as c FROM activity_events WHERE reviewed_report_id IS NULL"),
    queryOne("SELECT COUNT(*) as c FROM daily_reports WHERE report_date = ?", [todayDate]),
    queryOne("SELECT COUNT(*) as c FROM daily_reports WHERE report_date >= ?", [weekAgoDate]),
    queryAll(`
      SELECT u.id, u.email, u.role, u.created_at,
             COUNT(d.id) as device_count,
             COALESCE(s.ai_tier, 'byok') as ai_tier,
             COALESCE(s.managed_fallback_enabled, 0) as managed_fallback_enabled
      FROM users u
      LEFT JOIN devices d ON d.user_id = u.id
      LEFT JOIN ai_user_settings s ON s.user_id = u.id
      GROUP BY u.id
      ORDER BY u.created_at DESC
    `),
  ]);

  const health = {
    tursoConnected: true,
    aiKeyConfigured: Boolean(process.env.AI_PROVIDER_KEY),
    defaultAiModel: DEFAULT_GEMINI_MODEL,
    smtpConfigured: Boolean(process.env.SMTP_EMAIL && process.env.SMTP_PASSWORD),
    vapidConfigured: Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
    encryptionConfigured: Boolean(process.env.ENCRYPTION_KEY),
    cronSecretConfigured: Boolean(process.env.CRON_SECRET),
  };

  const metrics = {
    totalUsers: Number(userCountRow?.c ?? 0),
    activeDevices24h: Number(activeDevicesRow?.c ?? 0),
    unreviewedEvents: Number(queuedEventsRow?.c ?? 0),
    reportsToday: Number(reportsTodayRow?.c ?? 0),
    reportsLast7d: Number(reportsWeekRow?.c ?? 0),
  };

  const users = usersRows.map((r) => ({
    id: Number(r.id),
    email: String(r.email),
    role: String(r.role),
    createdAt: String(r.created_at),
    deviceCount: Number(r.device_count ?? 0),
    aiTier: String(r.ai_tier || "byok"),
    managedEnabled: Number(r.managed_fallback_enabled || 0) === 1 || String(r.ai_tier) === "managed",
  }));

  return (
    <AdminClient
      currentUser={{ id: user.id, email: user.email, role }}
      health={health}
      metrics={metrics}
      users={users}
    />
  );
}
