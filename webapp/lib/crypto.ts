/**
 * Field-level encryption for sensitive data at rest.
 *
 * Uses AES-256-GCM with a server-side key stored as ENCRYPTION_KEY env var.
 * Each encrypted value gets a unique random IV, stored alongside the ciphertext.
 *
 * Format: base64(iv + ciphertext + authTag)
 * - iv: 12 bytes
 * - authTag: 16 bytes (appended by GCM)
 *
 * This protects against:
 * - Direct database access (Turso dashboard, DB dumps)
 * - Log files containing raw query data
 *
 * It does NOT protect against a compromised server runtime (which holds the key).
 * For an open-source self-hosted app, this is the appropriate threat model.
 */

import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

function getKey(): Buffer {
  const hex = process.env.ENCRYPTION_KEY;
  if (!hex) {
    throw new Error("ENCRYPTION_KEY env var not set — cannot encrypt/decrypt data");
  }
  const buf = Buffer.from(hex, "hex");
  if (buf.length !== 32) {
    throw new Error(`ENCRYPTION_KEY must be 64 hex chars (32 bytes), got ${hex.length} chars`);
  }
  return buf;
}

/** Encrypt a plaintext string. Returns a base64-encoded blob. */
export function encrypt(plaintext: string): string {
  if (!plaintext) return plaintext; // don't encrypt empty strings

  const key = getKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  // iv + ciphertext + tag
  const combined = Buffer.concat([iv, encrypted, tag]);
  return combined.toString("base64");
}

/** Decrypt a base64-encoded blob back to plaintext. */
export function decrypt(encoded: string): string {
  if (!encoded) return encoded;

  const key = getKey();
  const combined = Buffer.from(encoded, "base64");

  if (combined.length < IV_LENGTH + TAG_LENGTH) {
    // Too short to be encrypted data — return as-is (legacy unencrypted value)
    return encoded;
  }

  const iv = combined.subarray(0, IV_LENGTH);
  const tag = combined.subarray(combined.length - TAG_LENGTH);
  const ciphertext = combined.subarray(IV_LENGTH, combined.length - TAG_LENGTH);

  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    // Decryption failed — likely a legacy unencrypted value
    return encoded;
  }
}

/** Encrypt an object's specified fields, returning a new object. */
export function encryptFields<T extends Record<string, any>>(
  obj: T,
  fields: (keyof T)[]
): T {
  const result = { ...obj };
  for (const field of fields) {
    if (typeof result[field] === "string" && result[field]) {
      (result as any)[field] = encrypt(result[field] as string);
    }
  }
  return result;
}

/** Decrypt an object's specified fields, returning a new object. */
export function decryptFields<T extends Record<string, any>>(
  obj: T,
  fields: (keyof T)[]
): T {
  const result = { ...obj };
  for (const field of fields) {
    if (typeof result[field] === "string" && result[field]) {
      (result as any)[field] = decrypt(result[field] as string);
    }
  }
  return result;
}
