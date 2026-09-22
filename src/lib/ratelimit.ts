import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../env";
import { fail } from "./errors";

/**
 * Per-IP rate limits in the D1 `rate_limits` table (§2), fixed 60 s windows.
 * "auth" = the routes that can be hammered without a session (ask for a link,
 * open a link, log in with a password): 10 a minute. Everything else: 120.
 */
export const LIMITS = { auth: 10, api: 120 } as const;
const WINDOW_MS = 60_000;

const AUTH_ROUTES = new Set(["POST /api/auth/magic-link", "GET /api/auth/verify", "POST /api/auth/login"]);

export function bucketFor(method: string, path: string): keyof typeof LIMITS {
  return AUTH_ROUTES.has(`${method} ${path.replace(/\/+$/, "")}`) ? "auth" : "api";
}

export const rateLimit: MiddlewareHandler<AppEnv> = async (c, next) => {
  const path = new URL(c.req.url).pathname;
  const bucket = bucketFor(c.req.method, path);
  const limit = LIMITS[bucket];
  const ip = c.req.header("cf-connecting-ip") ?? "unknown";
  const now = Date.now();
  const windowStartMs = Math.floor(now / WINDOW_MS) * WINDOW_MS;
  const resetSeconds = Math.max(1, Math.ceil((windowStartMs + WINDOW_MS - now) / 1000));

  let count = 0;
  try {
    const row = await c.env.DB.prepare(
      `INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN rate_limits.window_start = excluded.window_start THEN rate_limits.count + 1 ELSE 1 END,
         window_start = excluded.window_start
       RETURNING count`,
    )
      .bind(`${bucket}:${ip}`, new Date(windowStartMs).toISOString())
      .first<{ count: number }>();
    count = row?.count ?? 0;
  } catch (err) {
    // Fail open: a D1 hiccup must not lock everyone out. Logged, no IP.
    console.log(JSON.stringify({ rate_limit_error: String(err instanceof Error ? err.message : err) }));
  }

  const remaining = Math.max(0, limit - count);
  if (count > limit) {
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
