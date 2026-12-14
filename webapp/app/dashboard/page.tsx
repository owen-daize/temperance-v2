import { redirect } from "next/navigation";
import { getCurrentUser, getPartnerFor, getMonitoredUsers, isAdmin } from "@/lib/auth";
import { queryAll, queryOne } from "@/lib/db";
import DashboardClient from "./DashboardClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ viewUser?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const freshRole = await queryOne("SELECT role FROM users WHERE id = ?", [user.id]);
  const dbRole = freshRole ? String(freshRole.role) : user.role;

  const params = await searchParams;
  // Use the session token's active view role (set by /api/auth/switch-role)
  // so admins/owners who are also partners can switch between Personal and Partner view.
  const isPartnerView = user.role === "partner";

  // Find monitored users (both partner_links and legacy users.partner_id)
  const monitoredUsers = await getMonitoredUsers(user.id);
  const oldLinks = await queryAll("SELECT id, email FROM users WHERE partner_id = ?", [user.id]);
  for (const r of oldLinks) {
    const uid = Number(r.id);
    if (!monitoredUsers.some((m) => m.id === uid)) {
      monitoredUsers.push({ id: uid, email: String(r.email) });
    }
  }

  let selectedMonitoredUser: { id: number; email: string } | null = null;
  if (isPartnerView && monitoredUsers.length > 0) {
    const reqId = params.viewUser ? Number(params.viewUser) : null;
    selectedMonitoredUser =
      monitoredUsers.find((m) => m.id === reqId) || monitoredUsers[0];
  }

  const targetUserId = isPartnerView
    ? selectedMonitoredUser?.id ?? 0
    : user.id;

  // User's own partner (when in user view)
  const userPartner = !isPartnerView ? await getPartnerFor(user.id) : null;

  // Devices for target user
  const deviceRows = targetUserId
    ? await queryAll(
        `SELECT id, name, platform, logging_status, logging_stopped_at, last_seen, client_version, created_at
         FROM devices
         WHERE user_id = ? AND (app_type IS NULL OR app_type = 'temperance')
         ORDER BY created_at DESC`,
        [targetUserId]
      )
    : [];

  const devices = deviceRows.map((d) => ({
    id: Number(d.id),
    name: String(d.name),
    platform: String(d.platform || "unknown"),
    logging_status: String(d.logging_status || "active"),
    logging_stopped_at: d.logging_stopped_at ? String(d.logging_stopped_at) : null,
    last_seen: d.last_seen ? String(d.last_seen) : null,
    client_version: d.client_version ? String(d.client_version) : null,
    created_at: String(d.created_at),
  }));

  // Pending partner invites (sent & received, supporting both directions)
  const sentRows = await queryAll(
    `SELECT id, to_email, status, COALESCE(direction, 'request_partner') as direction, created_at
     FROM partner_invites WHERE from_user = ? AND status = 'pending' ORDER BY created_at DESC`,
    [user.id]
  );
  const receivedRows = await queryAll(
    `SELECT pi.id, u.email as from_email, pi.status, COALESCE(pi.direction, 'request_partner') as direction, pi.created_at
     FROM partner_invites pi
     JOIN users u ON u.id = pi.from_user
     WHERE LOWER(pi.to_email) = LOWER(?) AND pi.status = 'pending'
     ORDER BY pi.created_at DESC`,
    [user.email]
  );

  // Check if user has Dominion devices (for quick nav link)
  const domRow = await queryOne(
    "SELECT id FROM devices WHERE user_id = ? AND app_type = 'dominion' LIMIT 1",
    [user.id]
  );

  return (
    <DashboardClient
      user={{ id: user.id, email: user.email, role: dbRole }}
      isAdminUser={isAdmin(dbRole)}
      isPartnerView={isPartnerView}
      partner={userPartner ? { id: userPartner.id, email: userPartner.email } : null}
      monitoredUsers={monitoredUsers}
      selectedMonitoredUserId={selectedMonitoredUser?.id ?? null}
      devices={devices}
      hasDominion={Boolean(domRow)}
      pendingInvites={{
        sent: sentRows.map((r) => ({
          id: Number(r.id),
          to_email: String(r.to_email),
          status: String(r.status),
          direction: String(r.direction || "request_partner"),
          created_at: String(r.created_at),
        })),
        received: receivedRows.map((r) => ({
          id: Number(r.id),
          from_email: String(r.from_email),
          status: String(r.status),
          direction: String(r.direction || "request_partner"),
          created_at: String(r.created_at),
        })),
      }}
    />
  );
}
