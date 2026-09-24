import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../env";
import { fail } from "./errors";
import { presentedToken, readSession } from "./session";

/**
 * Per-IP rate limits (§2, Phase A R11). Three buckets:
 *
 * - "auth"  = the routes that can be hammered without a session (ask for a link,
 *   open a link, log in with a password): 10 a minute, key `auth:<ip>`, counted in
 *   the D1 `rate_limits` table (fixed 60 s windows, shared by every isolate).
 * - "model" = the routes that spend the Spark (scans, voice, chat messages,
 *   recipes, plan generate): 120 a minute, key `model:<ip>`, also in D1.
 * - "api"   = everything else, in an IN-MEMORY token bucket per Worker isolate:
 *   120 a minute per IP for signed-out requests, and (BH-40) 240 a minute per USER
 *   for signed-in ones (key `u:<user id>`, so phones sharing a carrier IP do not
 *   share a bucket). BEST EFFORT: each isolate counts on its own and forgets when it
 *   is recycled. It writes nothing to D1, because the free plan allows 100,000 D1
 *   row writes a day and one write per request would run out first.
 */
export const LIMITS = { auth: 10, model: 120, api: 120 } as const;
/** BH-40: the "api" bucket of a signed-in user, per user. */
export const API_PER_USER = 240;
export type Bucket = keyof typeof LIMITS;
/** Where each bucket is counted (ops/route-table.ts prints it in API.md). */
export const LIMITER: Record<Bucket, string> = { auth: "D1", model: "D1", api: "in memory, per isolate, best effort" };
const WINDOW_MS = 60_000;

const AUTH_ROUTES = new Set(["POST /api/auth/magic-link", "GET /api/auth/verify", "POST /api/auth/login"]);
/** Model routes, as real paths or as route patterns (":id"). */
const MODEL_ROUTES = [
  /^POST \/api\/coach\/scan\/(physique|food|posture|outfit)$/,
  /^POST \/api\/coach\/voice$/,
  /^POST \/api\/coach\/threads\/[^/]+\/messages$/,
  /^POST \/api\/coach\/recipes$/,
  /^POST \/api\/plan\/generate$/,
];

export function bucketFor(method: string, path: string): Bucket {
  const key = `${method} ${path.replace(/\/+$/, "")}`;
  if (AUTH_ROUTES.has(key)) return "auth";
  if (MODEL_ROUTES.some((re) => re.test(key))) return "model";
  return "api";
}

// ---------------------------------------------------------------- in-memory token bucket ("api")

const MAX_KEYS = 10_000;
const buckets = new Map<string, { tokens: number; at: number }>();

/**
 * Takes one token for `key` (an IP, or "u:<user id>") from a bucket of `size` that
 * refills `size` a minute. Returns the tokens left and seconds until one is back /
 * the bucket is full.
 */
export function takeToken(key: string, now: number = Date.now(), size: number = LIMITS.api): { ok: boolean; remaining: number; reset: number } {
  const refill = size / WINDOW_MS;
  let b = buckets.get(key);
  if (!b) {
    if (buckets.size >= MAX_KEYS) buckets.clear(); // bounded memory; best effort by design
    b = { tokens: size, at: now };
    buckets.set(key, b);
  } else {
    b.tokens = Math.min(size, b.tokens + (now - b.at) * refill);
    b.at = now;
  }
  if (b.tokens < 1) {
    return { ok: false, remaining: 0, reset: Math.max(1, Math.ceil((1 - b.tokens) / refill / 1000)) };
  }
  b.tokens -= 1;
  return { ok: true, remaining: Math.floor(b.tokens), reset: Math.max(1, Math.ceil((size - b.tokens) / refill / 1000)) };
}

// ---------------------------------------------------------------- D1 fixed windows ("auth", "model")

async function d1Count(db: D1Database, key: string, windowStartMs: number): Promise<number> {
  try {
    const row = await db
      .prepare(
        `INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?)
         ON CONFLICT(key) DO UPDATE SET
           count = CASE WHEN rate_limits.window_start = excluded.window_start THEN rate_limits.count + 1 ELSE 1 END,
           window_start = excluded.window_start
         RETURNING count`,
      )
      .bind(key, new Date(windowStartMs).toISOString())
      .first<{ count: number }>();
    return row?.count ?? 0;
  } catch (err) {
    // Fail open: a D1 hiccup must not lock everyone out. Logged, no IP.
    console.log(JSON.stringify({ rate_limit_error: String(err instanceof Error ? err.message : err) }));
    return 0;
  }
}

// ---------------------------------------------------------------- per email ("ml", BH-12)

/** Sign-in emails per address: 3 in a fixed 15-minute window, key `ml:<email hash>` in D1. */
export const EMAIL_LINKS = { max: 3, windowMs: 15 * 60_000 } as const;

/**
 * Counts one sign-in email for `emailHash`. `ok: false` once the window's 3 are used,
 * with the seconds until the window ends.
 */
export async function takeEmailLink(db: D1Database, emailHash: string, now: number = Date.now()): Promise<{ ok: boolean; retryAfter: number }> {
  const windowStartMs = Math.floor(now / EMAIL_LINKS.windowMs) * EMAIL_LINKS.windowMs;
  const count = await d1Count(db, `ml:${emailHash}`, windowStartMs);
  return { ok: count <= EMAIL_LINKS.max, retryAfter: Math.max(1, Math.ceil((windowStartMs + EMAIL_LINKS.windowMs - now) / 1000)) };
}

export const rateLimit: MiddlewareHandler<AppEnv> = async (c, next) => {
  const path = new URL(c.req.url).pathname;
  const bucket = bucketFor(c.req.method, path);
  let limit: number = LIMITS[bucket];
  const ip = c.req.header("cf-connecting-ip") ?? "unknown";
  const now = Date.now();

  let allowed: boolean;
  let remaining: number;
  let resetSeconds: number;
  if (bucket === "api") {
    // BH-40: a request with a session counts against its user (240 a minute); the
    // session read here is kept for requireAuth (no second D1 read).
    let key = ip;
    if (presentedToken(c)) {
      const s = await readSession(c);
      c.set("sessionRead", s);
      if (s) {
        key = `u:${s.user.id}`;
        limit = API_PER_USER;
      }
    }
    const t = takeToken(key, now, limit);
    allowed = t.ok;
    remaining = t.remaining;
    resetSeconds = t.reset;
  } else {
    const windowStartMs = Math.floor(now / WINDOW_MS) * WINDOW_MS;
    resetSeconds = Math.max(1, Math.ceil((windowStartMs + WINDOW_MS - now) / 1000));
    const count = await d1Count(c.env.DB, `${bucket}:${ip}`, windowStartMs);
    allowed = count <= limit;
    remaining = Math.max(0, limit - count);
  }

  if (!allowed) {
    const res = fail(c, "rate_limited", "Too many requests. Wait a moment and try again.", {
      retry_after_seconds: resetSeconds,
    });
    res.headers.set("Retry-After", String(resetSeconds));
    res.headers.set("X-RateLimit-Limit", String(limit));
    res.headers.set("X-RateLimit-Remaining", "0");
    res.headers.set("X-RateLimit-Reset", String(resetSeconds));
    return res;
  }
  await next();
  c.header("X-RateLimit-Limit", String(limit));
  c.header("X-RateLimit-Remaining", String(remaining));
  c.header("X-RateLimit-Reset", String(resetSeconds));
};
