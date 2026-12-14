import { execute, queryOne } from "@/lib/db";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

/**
 * Serverless-safe fixed-window rate limiter backed by Turso (`rate_limits` table).
 */
export async function checkRateLimit(
  bucketKey: string,
  maxHits: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const nowSec = Math.floor(Date.now() / 1000);
  try {
    const row = await queryOne(
      "SELECT window_start, hit_count FROM rate_limits WHERE bucket_key = ?",
      [bucketKey]
    );

    if (!row || nowSec - Number(row.window_start) >= windowSeconds) {
      await execute(
        `INSERT INTO rate_limits (bucket_key, window_start, hit_count)
         VALUES (?, ?, 1)
         ON CONFLICT(bucket_key) DO UPDATE SET window_start = excluded.window_start, hit_count = 1`,
        [bucketKey, nowSec]
      );
      return { allowed: true, remaining: Math.max(0, maxHits - 1), retryAfterSec: 0 };
    }

    const currentHits = Number(row.hit_count || 0);
    const windowStart = Number(row.window_start);
    if (currentHits >= maxHits) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, windowStart + windowSeconds - nowSec),
      };
    }

    await execute(
      "UPDATE rate_limits SET hit_count = hit_count + 1 WHERE bucket_key = ?",
      [bucketKey]
    );
    return {
      allowed: true,
      remaining: Math.max(0, maxHits - currentHits - 1),
      retryAfterSec: 0,
    };
  } catch (err) {
    // Fail open on transient DB errors rather than locking users out
    console.warn("Rate limit check error:", err);
    return { allowed: true, remaining: maxHits, retryAfterSec: 0 };
  }
}

export function clientIpFromHeaders(headers: Headers): string {
  const fwd = headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim().slice(0, 64);
  return (headers.get("x-real-ip") || "unknown").slice(0, 64);
}
