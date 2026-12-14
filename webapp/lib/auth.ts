/**
 * Temperance Web — Authentication helpers.
 */

import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { queryOne, queryAll } from "./db";

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET environment variable must be set in production");
  }
  return "temperance-local-dev-secret";
}
const TOKEN_EXPIRY = "7d";

export interface User {
  id: number;
  email: string;
  role: "user" | "partner" | "admin" | "owner";
  partner_id: number | null;
}

export function isAdmin(role: string): boolean {
  return role === "admin" || role === "owner";
}

export function isOwner(role: string): boolean {
  return role === "owner";
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function createToken(user: User): string {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    getJwtSecret(),
    { expiresIn: TOKEN_EXPIRY }
  );
}

export function verifyToken(token: string): User | null {
  try {
    return jwt.verify(token, getJwtSecret()) as User;
  } catch {
    return null;
  }
}

export async function getCurrentUser(): Promise<User | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get("temperance-token")?.value;
  if (!token) return null;
  return verifyToken(token);
}

export interface DeviceAuth {
  id: number;
  user_id: number;
  app_type: string;
}

/**
 * Resolve a device from an API key (the `tmpr_…` key stored in devices.api_key).
 * Used by desktop/Dominion endpoints that authenticate with `x-api-key`.
 */
export async function deviceFromApiKey(apiKey: string | null | undefined): Promise<DeviceAuth | null> {
  if (!apiKey) return null;
  const d = await queryOne("SELECT id, user_id, app_type FROM devices WHERE api_key = ?", [apiKey]);
  if (!d) return null;
  return { id: Number(d.id), user_id: Number(d.user_id), app_type: String(d.app_type ?? "temperance") };
}

/**
 * Pull the caller's API key from any of the places clients put it:
 * `x-api-key` header (Dominion), `Authorization: Bearer`, or an explicit value
 * (query param / body field) passed by the route.
 */
export function apiKeyFromRequest(req: Request, explicit?: string | null): string | null {
  const header = req.headers.get("x-api-key");
  if (header) return header;
  const auth = req.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return explicit ?? null;
}

export async function getUserById(id: number): Promise<User | null> {
  const row = await queryOne("SELECT id, email, role, partner_id FROM users WHERE id = ?", [id]);
  if (!row) return null;
  return { id: Number(row.id), email: String(row.email), role: row.role as "user" | "partner", partner_id: row.partner_id ? Number(row.partner_id) : null };
}

export async function getPartnerFor(userId: number): Promise<User | null> {
  // Check if this user has a partner_id set (user → their partner)
  const user = await queryOne("SELECT partner_id FROM users WHERE id = ?", [userId]);
  if (user?.partner_id) {
    const partner = await queryOne("SELECT id, email, role, partner_id FROM users WHERE id = ?", [Number(user.partner_id)]);
    if (partner) return { id: Number(partner.id), email: String(partner.email), role: partner.role as "user" | "partner", partner_id: partner.partner_id ? Number(partner.partner_id) : null };
  }
  // Check if someone else has this user as their partner
  const reverse = await queryOne("SELECT id, email, role, partner_id FROM users WHERE partner_id = ?", [userId]);
  if (reverse) return { id: Number(reverse.id), email: String(reverse.email), role: reverse.role as "user" | "partner", partner_id: reverse.partner_id ? Number(reverse.partner_id) : null };
  return null;
}

/** Get all users that this partner monitors (via partner_links). */
export async function getMonitoredUsers(partnerId: number): Promise<{ id: number; email: string }[]> {
  const rows = await queryAll(
    `SELECT u.id, u.email FROM partner_links pl
     JOIN users u ON u.id = pl.user_id
     WHERE pl.partner_id = ? ORDER BY pl.created_at`,
    [partnerId]
  );
  return rows.map(r => ({ id: Number(r.id), email: String(r.email) }));
}
