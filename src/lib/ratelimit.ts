import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../env";
import { fail } from "./errors";
import { presentedToken, readSession } from "./session";

/**
 * Per-IP rate limits (§2, Phase A R11). Three buckets:
 *
 * - "auth"  = the routes that can be hammered without a session (ask for a sign-in
 *   code, type the code, log in with a password): 10 a minute, key `auth:<ip>`, counted in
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

const AUTH_ROUTES = new Set(["POST /api/auth/code", "POST /api/auth/code/verify", "POST /api/auth/login"]);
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

/** Counts one hit for `key` in its fixed window; throws when D1 does (see d1Count). */
async function d1CountOrThrow(db: D1Database, key: string, windowStartMs: number): Promise<number> {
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
}

async function d1Count(db: D1Database, key: string, windowStartMs: number): Promise<number> {
  try {
    return await d1CountOrThrow(db, key, windowStartMs);
  } catch (err) {
    // Fail open: a D1 hiccup must not lock everyone out. Logged, no IP.
    console.log(JSON.stringify({ rate_limit_error: String(err instanceof Error ? err.message : err) }));
    return 0;
  }
}

// ---------------------------------------------------------------- owner dashboard unlock (8.37)

/**
 * One owner-dashboard password try from `ip`: at most `max` in any minute, counted in D1
 * (shared by every isolate; an in-memory bucket alone did not hold on Cloudflare, where
 * the tries land on different isolates). One `rate_limits` row per IP per minute, key
 * `unlock:<ip>:<minute start ms>`; the limit is a sliding window: this minute's tries plus
 * last minute's, weighted by how much of last minute still lies inside the past 60 s. A
 * plain fixed window let a burst over a minute boundary through (seen on the test Worker:
 * 8 tries, 3 before and 5 after the boundary, no 429). If D1 itself fails (for example the
 * account's daily write limit), the in-memory bucket counts instead, so the owner can still
 * get in; the caller's 1 s wait on a wrong password stays either way.
 */
export async function takeUnlock(db: D1Database, ip: string, max: number, now: number = Date.now()): Promise<{ ok: boolean; retryAfter: number; counter: "D1" | "memory" }> {
  const windowStartMs = Math.floor(now / WINDOW_MS) * WINDOW_MS;
  const prevStartMs = windowStartMs - WINDOW_MS;
  try {
    const cur = await d1CountOrThrow(db, `unlock:${ip}:${windowStartMs}`, windowStartMs);
    const prevRow = await db
      .prepare("SELECT count FROM rate_limits WHERE key = ? AND window_start = ?")
      .bind(`unlock:${ip}:${prevStartMs}`, new Date(prevStartMs).toISOString())
      .first<{ count: number }>();
    return unlockVerdict(cur, prevRow?.count ?? 0, max, (now - windowStartMs) / WINDOW_MS);
  } catch (err) {
    console.log(JSON.stringify({ rate_limit_error: String(err instanceof Error ? err.message : err), fallback: "unlock in memory" }));
    const t = takeToken(`unlock:${ip}`, now, max);
    return { ok: t.ok, retryAfter: t.reset, counter: "memory" };
  }
}

/**
 * The sliding-window verdict: `cur` tries this minute (this one included), `prev` last
 * minute, `f` = how far into this minute we are (0..1). Allowed while
 * cur + prev × (1 − f) ≤ max. Retry-After: seconds until one more try would be allowed.
 */
export function unlockVerdict(cur: number, prev: number, max: number, f: number): { ok: boolean; retryAfter: number; counter: "D1" } {
  const estimate = cur + prev * (1 - f);
  if (estimate <= max) return { ok: true, retryAfter: 0, counter: "D1" };
  // The next try counts as cur + 1 in this minute, or as 1 in the next minute (with cur
  // as that minute's "last minute").
  const room = max - 1;
  let wait: number;
  if (cur <= room && prev > 0) wait = Math.max(0, (1 - (room - cur) / prev) - f) * 60;
  else wait = (1 - f) * 60 + (cur > room ? Math.max(0, 1 - room / cur) * 60 : 0);
  return { ok: false, retryAfter: Math.max(1, Math.ceil(wait - 1e-9)), counter: "D1" };
}

// ---------------------------------------------------------------- per email ("ml", BH-12)

/** Sign-in emails per address: at most 3 in ANY 15 minutes (fix round 1, R1-10: a sliding window). */
export const EMAIL_LINKS = { max: 3, windowMs: 15 * 60_000 } as const;

/**
 * Counts one sign-in email for `emailHash`: one `rate_limits` row per email sent, key
 * `ml2:<hash>:<ms>:<random>`, window_start = when it was sent. The row goes in only while
 * fewer than 3 rows of that address are younger than 15 minutes (one statement, so two
 * sends at once cannot both squeeze past). BH-12's fixed 15-minute windows let 3 through
 * just before an edge and 3 more just after (R1-10: 6 in 22 seconds on the test Worker).
 * `ok: false` with the seconds until the oldest of the three is 15 minutes old.
 * Fails open (a D1 hiccup must not lock everyone out), logged without the address.
 */
export async function takeEmailLink(db: D1Database, emailHash: string, now: number = Date.now()): Promise<{ ok: boolean; retryAfter: number }> {
  const from = `ml2:${emailHash}:`;
  const to = `ml2:${emailHash};`; // ";" sorts right after ":": the key range of this address
  const since = new Date(now - EMAIL_LINKS.windowMs).toISOString();
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("");
  try {
    const r = await db
      .prepare(
        `INSERT INTO rate_limits (key, count, window_start)
         SELECT ?1, 1, ?2 WHERE (SELECT COUNT(*) FROM rate_limits WHERE key >= ?3 AND key < ?4 AND window_start > ?5) < ?6`,
      )
      .bind(`${from}${now}:${rand}`, new Date(now).toISOString(), from, to, since, EMAIL_LINKS.max)
      .run();
    if ((r.meta.changes ?? 0) > 0) return { ok: true, retryAfter: 0 };
    const oldest = await db
      .prepare("SELECT MIN(window_start) AS t FROM rate_limits WHERE key >= ? AND key < ? AND window_start > ?")
      .bind(from, to, since)
      .first<{ t: string | null }>();
    const t = oldest?.t ? Date.parse(oldest.t) : now;
    return { ok: false, retryAfter: Math.max(1, Math.ceil((t + EMAIL_LINKS.windowMs - now) / 1000)) };
  } catch (err) {
    console.log(JSON.stringify({ rate_limit_error: String(err instanceof Error ? err.message : err), limit: "email" }));
    return { ok: true, retryAfter: 0 };
  }
}

// ---------------------------------------------------------------- per day (fix round 1, R1-2 and R1-11)

/**
 * R1-2: sign-in emails a day. The Gmail script may send 100 a day (Google's limit for a
 * personal Gmail), and one person must not be able to use them all up and lock everyone
 * else out until the next day. Counted in D1 (`rate_limits`, keys `day:...`, kept 2 days
 * by the hourly clean-up).
 * - perDay 80: every sign-in email of the whole app in a UTC day, all addresses together.
 *   20 of Google's 100 stay spare for Ethan's own check emails and because Google counts a
 *   rolling 24 hours while this counts UTC days.
 * - perIp 10: from one connection in a UTC day. A person needs 1 to 3 (sign up, a new
 *   code, another device); 10 leaves room for a home or office sharing one IP.
 * - perIpHour 4 (final fixes 3/5, R2-4): from one connection in a clock hour, so a few
 *   connections cannot spend the day's 80 in one burst: 8 connections need at least 3
 *   hours, and every connection that floods is held to 4 an hour.
 * - A "connection" is one IPv4 address, or one IPv6 /64 block (R2-4: one phone or home
 *   gets a whole /64 and could otherwise pick a new address for every send).
 * - gmailFloor 20: when the Gmail script says it has 20 or fewer left today, the day is
 *   treated as full (its own count wins over ours).
 */
export const MAIL_DAY = { perDay: 80, perIp: 10, perIpHour: 4, gmailDaily: 100, gmailFloor: 20 } as const;

export type MailCaps = { ns: string; perDay: number; perIp: number; perIpHour: number };

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const dayStart = (now: number) => Math.floor(now / DAY_MS) * DAY_MS;
const toNextDay = (now: number) => Math.max(1, Math.ceil((dayStart(now) + DAY_MS - now) / 1000));

/**
 * R2-4: the connection an IP belongs to: an IPv4 address as it is, an IPv6 address as its
 * /64 block ("2001:db8:1:2::/64"); an IPv4-mapped IPv6 address as its IPv4 address.
 */
export function connectionOf(ip: string): string {
  const a = ip.trim().toLowerCase();
  if (!a.includes(":")) return a;
  const v4 = a.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4) return v4[1]!;
  const [head = "", tail] = a.split("::", 2);
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const groups = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t];
  const first = groups.slice(0, 4).map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16).toString(16) : "x"));
  while (first.length < 4) first.push("0");
  return `${first.join(":")}::/64`;
}

/** "in 1 minute", "in 42 minutes", "in an hour" (never more: every wait here is at most an hour). */
export function inMinutes(seconds: number): string {
  const m = Math.max(1, Math.ceil(seconds / 60));
  return m >= 60 ? "in an hour" : m === 1 ? "in 1 minute" : `in ${m} minutes`;
}

/**
 * Takes one sign-in email from the allowances, in this order: the connection's this hour
 * (perIpHour), the connection's today (perIp), then the whole app's today (perDay).
 * `ok: false` says which one is used up ("connection_hour", "connection", "all"), with the
 * seconds until the next clock hour or 00:00 UTC. A refused connection spends none of the
 * app's allowance.
 */
export async function takeMailDay(db: D1Database, ip: string, caps: MailCaps, now: number = Date.now()): Promise<{ ok: boolean; reason: "connection_hour" | "connection" | "all" | null; retryAfter: number }> {
  const conn = connectionOf(ip);
  const hour = Math.floor(now / HOUR_MS) * HOUR_MS;
  const hourCount = await d1Count(db, `day:mailhr:${caps.ns}${conn}`, hour);
  if (hourCount > caps.perIpHour) return { ok: false, reason: "connection_hour", retryAfter: Math.max(1, Math.ceil((hour + HOUR_MS - now) / 1000)) };
  const start = dayStart(now);
  const ipCount = await d1Count(db, `day:mailip:${caps.ns}${conn}`, start);
  if (ipCount > caps.perIp) return { ok: false, reason: "connection", retryAfter: toNextDay(now) };
  const all = await d1Count(db, `day:mail:${caps.ns}`, start);
  if (all > caps.perDay) return { ok: false, reason: "all", retryAfter: toNextDay(now) };
  return { ok: true, reason: null, retryAfter: 0 };
}

/**
 * R1-2: the Gmail script's own count. After a send it says how many it may still send
 * today; when that is at most gmailFloor, today's count is raised to the cap, so no more
 * codes go out today (Google would refuse them anyway, and Resend reaches only Ethan).
 */
export async function noteGmailLeft(db: D1Database, left: number, caps: MailCaps, now: number = Date.now()): Promise<void> {
  const used = MAIL_DAY.gmailDaily - left;
  const floorUsed = MAIL_DAY.gmailDaily - MAIL_DAY.gmailFloor;
  const count = used >= floorUsed ? caps.perDay : Math.round((used / floorUsed) * caps.perDay);
  try {
    await db
      .prepare("UPDATE rate_limits SET count = MAX(count, ?) WHERE key = ? AND window_start = ?")
      .bind(count, `day:mail:${caps.ns}`, new Date(dayStart(now)).toISOString())
      .run();
  } catch (err) {
    console.log(JSON.stringify({ rate_limit_error: String(err instanceof Error ? err.message : err), limit: "gmail_left" }));
  }
}

/**
 * R1-11, changed by R2-5 (final fixes 3/5): wrong sign-in codes per address, across every
 * code sent to it. 5 tries a code, a new code every minute and 3 codes in 15 minutes still
 * gave about 1,440 guesses a day at one account. After 20 wrong tries (counted over at most
 * 24 hours) the address is paused for 1 hour: no code is checked (the right one included)
 * and no new code is emailed. When the hour is over, the count starts again from 0. Before
 * R2-5 the pause lasted until 00:00 UTC and codes were still emailed, so a stranger could
 * shut a real person out for the rest of the day.
 * One `rate_limits` row per address, key `day:wrong:<email hash>` (kept 2 days by the
 * hourly clean-up): `count` wrong tries; `window_start` = when this count began, or, once
 * it reaches 20, when the pause began.
 */
export const WRONG_CODES = { max: 20, pauseMs: HOUR_MS, countMs: DAY_MS } as const;

/** Is this address paused? `retryAfter`: seconds until the pause is over. Fails open. */
export async function wrongCodePause(db: D1Database, emailHash: string, now: number = Date.now()): Promise<{ paused: boolean; retryAfter: number }> {
  try {
    const r = await db
      .prepare("SELECT count, window_start FROM rate_limits WHERE key = ?")
      .bind(`day:wrong:${emailHash}`)
      .first<{ count: number; window_start: string }>();
    if (!r || r.count < WRONG_CODES.max) return { paused: false, retryAfter: 0 };
    const until = Date.parse(r.window_start) + WRONG_CODES.pauseMs;
    if (!(until > now)) return { paused: false, retryAfter: 0 };
    return { paused: true, retryAfter: Math.max(1, Math.ceil((until - now) / 1000)) };
  } catch (err) {
    console.log(JSON.stringify({ rate_limit_error: String(err instanceof Error ? err.message : err), limit: "wrong_codes" }));
    return { paused: false, retryAfter: 0 };
  }
}

/**
 * Counts one wrong code for this address (one statement, so two at once cannot both miss
 * the 20th). A count whose pause is over, or older than 24 hours without reaching 20,
 * starts again at 1. The 20th sets `window_start` to now: the pause begins. Fails open.
 */
export async function countWrongCode(db: D1Database, emailHash: string, now: number = Date.now()): Promise<number> {
  const stale = `((rate_limits.count >= ?3 AND rate_limits.window_start <= ?4) OR (rate_limits.count < ?3 AND rate_limits.window_start <= ?5))`;
  try {
    const row = await db
      .prepare(
        `INSERT INTO rate_limits (key, count, window_start) VALUES (?1, 1, ?2)
         ON CONFLICT(key) DO UPDATE SET
           count = CASE WHEN ${stale} THEN 1 ELSE rate_limits.count + 1 END,
           window_start = CASE WHEN ${stale} THEN ?2 WHEN rate_limits.count + 1 = ?3 THEN ?2 ELSE rate_limits.window_start END
         RETURNING count`,
      )
      .bind(
        `day:wrong:${emailHash}`,
        new Date(now).toISOString(),
        WRONG_CODES.max,
        new Date(now - WRONG_CODES.pauseMs).toISOString(),
        new Date(now - WRONG_CODES.countMs).toISOString(),
      )
      .first<{ count: number }>();
    return row?.count ?? 0;
  } catch (err) {
    console.log(JSON.stringify({ rate_limit_error: String(err instanceof Error ? err.message : err), limit: "wrong_codes" }));
    return 0;
  }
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
