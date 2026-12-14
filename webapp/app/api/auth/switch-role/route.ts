import { NextResponse } from "next/server";
import { getCurrentUser, createToken } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { cookies } from "next/headers";

export async function POST() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const newRole = user.role === "partner" ? "user" : "partner";

  // Re-read partner_id from DB to ensure it's current
  const row = await queryOne("SELECT partner_id FROM users WHERE id = ?", [user.id]);

  const token = createToken({
    id: user.id,
    email: user.email,
    role: newRole as "user" | "partner",
    partner_id: row?.partner_id ? Number(row.partner_id) : null,
  });

  const cookieStore = await cookies();
  cookieStore.set("temperance-token", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60,
    path: "/",
  });

  return NextResponse.json({ ok: true, role: newRole });
}
