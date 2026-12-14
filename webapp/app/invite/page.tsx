import { getCurrentUser } from "@/lib/auth";
import { queryAll } from "@/lib/db";
import InviteClient from "./InviteClient";

export default async function InvitePage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const params = await searchParams;
  const inviteEmail = params.email || "";
  const user = await getCurrentUser();

  let receivedInvites: { id: number; from_email: string; status: string; created_at: string }[] = [];

  if (user) {
    const rows = await queryAll(
      `SELECT pi.id, u.email as from_email, pi.status, pi.created_at
       FROM partner_invites pi JOIN users u ON u.id = pi.from_user
       WHERE pi.to_email = ? AND pi.status = 'pending' ORDER BY pi.created_at DESC`,
      [user.email.toLowerCase()]
    );
    receivedInvites = rows.map((r) => ({
      id: Number(r.id),
      from_email: String(r.from_email),
      status: String(r.status),
      created_at: String(r.created_at),
    }));
  }

  return (
    <InviteClient
      user={user ? { email: user.email, role: user.role } : null}
      invites={receivedInvites}
      inviteEmail={inviteEmail}
    />
  );
}
