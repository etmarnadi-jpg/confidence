// §4.15 Admin: `Authorization: Bearer <ADMIN_TOKEN>`, a session whose user is an admin, or
// (8.37, the owner dashboard) a valid `adm` cookie from POST /api/admin/unlock.
import { Hono, type MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { AppEnv } from "../env";
import { fail } from "../lib/errors";
import { safeEqual, verifyPassword } from "../lib/crypto";
import { readSession } from "../lib/session";
import { adminEmails, deleteSetting, inviteOnly, setSetting } from "../lib/settings";
import { allLimits, METRICS } from "../lib/limits";
import { pingModel } from "../lib/llm";
import { nowIso, ulid } from "../lib/ids";
import { body, check, q as qp, query } from "../lib/validate";
import { rankFor } from "../lib/xp";
import { newInviteCode } from "./friends";
import { deliver } from "../lib/notify";
import { PHOTO_BUDGET_MB } from "../lib/photos";
import { ADM_COOKIE, ADM_TTL_S, checkAdm, signAdm } from "../lib/signed";
import { takeUnlock } from "../lib/ratelimit";

export const admin = new Hono<AppEnv>();

/** The `adm` cookie's attributes (8.37): only the admin routes ever see it. */
const ADM_OPTS = { httpOnly: true, secure: true, sameSite: "Strict", path: "/api/admin" } as const;
/** 8.37: unlock tries per IP a minute (D1 `rate_limits`, sliding window, keys `unlock:<ip>:<minute>`; in memory only if D1 fails). */
export const UNLOCK_PER_MIN = 5;
/** 8.37: a wrong password answers after this fixed delay. */
export const UNLOCK_WRONG_DELAY_MS = 1000;

/**
 * Per route (not `admin.use`), so the two open routes below (unlock, lock) share the
 * path prefix without it. Order: the Bearer ADMIN_TOKEN, then the owner dashboard's
 * `adm` cookie (no D1 read), then the session (`is_admin` or admin.json's emails).
 */
const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const h = c.req.header("authorization") ?? "";
  const bearer = h.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : "";
  if (c.env.ADMIN_TOKEN && bearer && safeEqual(bearer, c.env.ADMIN_TOKEN)) return next();
  const adm = getCookie(c, ADM_COOKIE);
  if (adm && (await checkAdm(c.env.SESSION_SECRET, adm)) === "ok") return next();
  const read = c.get("sessionRead");
  const s = read !== undefined ? read : await readSession(c);
  if (!s) return fail(c, "unauthorized", "Please sign in.");
  c.set("user", s.user);
  c.set("sessionId", s.sessionId);
  c.set("userId", s.user.id);
  const isAdmin = s.user.is_admin === 1 || adminEmails().includes(s.user.email.toLowerCase());
  if (!isAdmin) return fail(c, "forbidden", "Admin only.");
  return next();
};

// POST /api/admin/unlock { password } — 8.37 owner dashboard, no session needed. The password is checked against the Worker secret ADMIN_DASHBOARD_HASH (PBKDF2). Right: 200 { ok: true } and the `adm` cookie (12 h, HttpOnly, Secure, SameSite=Strict, Path=/api/admin). Wrong: 401 invalid_login after a fixed 1 s. 5 tries a minute per IP, counted in D1 (`rate_limits`, one row per IP per minute, key `unlock:<ip>:<minute>`, one row write per try; sliding window: this minute plus the weighted last minute; if D1 fails, an in-memory count per isolate instead), then 429 rate_limited with retry_after_seconds and Retry-After.
admin.post("/api/admin/unlock", async (c) => {
  const ip = c.req.header("cf-connecting-ip") ?? "unknown";
  const t = await takeUnlock(c.env.DB, ip, UNLOCK_PER_MIN);
  if (!t.ok) {
    const res = fail(c, "rate_limited", "Too many tries. Wait a moment and try again.", { retry_after_seconds: t.retryAfter });
    res.headers.set("Retry-After", String(t.retryAfter));
    return res;
  }
  const input = await body(c, z.object({ password: z.string().min(1).max(200) }).strict());
  const hash = c.env.ADMIN_DASHBOARD_HASH;
  const right = !!hash && (await verifyPassword(input.password, hash));
  if (!right) {
    await new Promise((r) => setTimeout(r, UNLOCK_WRONG_DELAY_MS));
    return fail(c, "invalid_login", "That password is wrong.");
  }
  const { value } = await signAdm(c.env.SESSION_SECRET);
  setCookie(c, ADM_COOKIE, value, { ...ADM_OPTS, maxAge: ADM_TTL_S });
  return c.json({ ok: true });
});

// POST /api/admin/lock — 8.37: clears the owner dashboard's `adm` cookie. Open (an expired cookie can still be cleared); writes nothing.
admin.post("/api/admin/lock", async (c) => {
  deleteCookie(c, ADM_COOKIE, ADM_OPTS);
  return c.json({ ok: true });
});

/**
 * 8.37: users with any activity at or after `p` (a bound parameter): last seen, a task
 * done, a workout, a scan, a focus session or a chat message. The same sources as the
 * Users table's `last_active`.
 */
const activeSince = (p: string) => `(SELECT COUNT(*) FROM users u WHERE u.deleted_at IS NULL AND (
     u.last_seen_at >= ${p}
  OR EXISTS (SELECT 1 FROM task_completions t WHERE t.user_id = u.id AND t.status = 'done' AND t.completed_at >= ${p})
  OR EXISTS (SELECT 1 FROM workouts w WHERE w.user_id = u.id AND COALESCE(w.ended_at, w.started_at) >= ${p})
  OR EXISTS (SELECT 1 FROM scans s WHERE s.user_id = u.id AND s.created_at >= ${p})
  OR EXISTS (SELECT 1 FROM focus_sessions f WHERE f.user_id = u.id AND COALESCE(f.ended_at, f.started_at) >= ${p})
  OR EXISTS (SELECT 1 FROM coach_messages m WHERE m.user_id = u.id AND m.role = 'user' AND m.created_at >= ${p})))`;

// GET /api/admin/overview — counts, the Spark, invite-only, photo storage. 8.37 adds users_total (= users), new_week (= signups_7d), active_today (any activity since 00:00 UTC) and active_week (any activity in the last 7 days).
admin.get("/api/admin/overview", requireAdmin, async (c) => {
  const env = c.env;
  const now = Date.now();
  const dayStart = new Date(now).toISOString().slice(0, 10) + "T00:00:00.000Z";
  const since = (ms: number) => new Date(now - ms).toISOString();
  const [counts, calls, text, vision, invite] = await Promise.all([
    env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL) AS users,
              (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL AND created_at > ?1) AS signups_7d,
              ${activeSince("?2")} AS active_today,
              ${activeSince("?1")} AS active_week,
              (SELECT COUNT(*) FROM scans WHERE created_at >= ?2) AS scans_today,
              (SELECT COUNT(*) FROM coach_messages WHERE role = 'user' AND created_at >= ?2) AS chat_today,
              (SELECT COALESCE(SUM(length(bytes)), 0) FROM photos) AS photo_bytes,
              (SELECT COUNT(*) FROM photos) AS photos_count,
              (SELECT COUNT(DISTINCT user_id) FROM photos) AS users_with_photos`,
    )
      .bind(since(7 * 86_400_000), dayStart)
      .first<Record<string, number>>(),
    env.DB.prepare("SELECT ok, ms FROM model_calls WHERE created_at > ? ORDER BY ms").bind(since(86_400_000)).all<{ ok: number; ms: number }>(),
    pingModel(env, "text"),
    pingModel(env, "vision"),
    inviteOnly(env),
  ]);
  const ok = calls.results.filter((x) => x.ok === 1);
  const p50 = ok.length ? ok[Math.floor((ok.length - 1) / 2)]!.ms : null;
  const users = counts?.users ?? 0;
  const week = counts?.signups_7d ?? 0;
  return c.json({
    users,
    users_total: users,
    signups_7d: week,
    new_week: week,
    active_today: counts?.active_today ?? 0,
    active_week: counts?.active_week ?? 0,
    scans_today: counts?.scans_today ?? 0,
    chat_today: counts?.chat_today ?? 0,
    model_calls_24h: { ok: ok.length, failed: calls.results.length - ok.length, p50_ms: p50 },
    text_model: text ? "online" : "offline",
    vision_model: vision ? "online" : "offline",
    invite_only: invite,
    // R10: photos live in D1 (500 MB per database on the free plan); 400 MB is the photo budget.
    storage: {
      photos_mb: Math.round(((counts?.photo_bytes ?? 0) / (1024 * 1024)) * 100) / 100,
      photos_count: counts?.photos_count ?? 0,
      users_with_photos: counts?.users_with_photos ?? 0,
      budget_mb: PHOTO_BUDGET_MB,
    },
  });
});

// PATCH /api/admin/settings { invite_only?: bool } — D1 `settings`, overrides admin.json
admin.patch("/api/admin/settings", requireAdmin, async (c) => {
  const input = await body(c, z.object({ invite_only: z.boolean().optional() }).strict());
  if (input.invite_only !== undefined) await setSetting(c.env, "invite_only", input.invite_only ? "1" : "0");
  return c.json({ invite_only: await inviteOnly(c.env) });
});

// POST /api/admin/invites { max_uses, expires_at? } → code
admin.post("/api/admin/invites", requireAdmin, async (c) => {
  const input = await body(
    c,
    z
      .object({
        max_uses: z.number().int().min(1).max(100_000).nullable(),
        expires_at: z.string().datetime({ offset: true }).optional(),
        code: z.string().trim().regex(/^[A-Za-z0-9-]{4,32}$/).transform((s) => s.toUpperCase()).optional(),
      })
      .strict(),
  );
  if (input.expires_at && Date.parse(input.expires_at) <= Date.now()) return fail(c, "validation_failed", "expires_at is in the past.", { fields: ["expires_at"] });
  const now = nowIso();
  const code = input.code ?? newInviteCode(10);
  const expires = input.expires_at ? new Date(input.expires_at).toISOString() : null;
  const r = await c.env.DB.prepare(
    `INSERT INTO invite_codes (id, code, owner_user_id, uses, max_uses, expires_at, disabled, created_at, updated_at)
     VALUES (?, ?, NULL, 0, ?, ?, 0, ?, ?) ON CONFLICT(code) DO NOTHING RETURNING id, code, uses, max_uses, expires_at, disabled, created_at`,
  )
    .bind(ulid(), code, input.max_uses, expires, now, now)
    .first();
  if (!r) return fail(c, "conflict", "That code already exists.");
  return c.json({ invite: r, link: `${c.env.APP_ORIGIN}/?invite=${code}` }, 201);
});

// GET /api/admin/invites — admin-made codes first, then users' own
admin.get("/api/admin/invites", requireAdmin, async (c) => {
  const r = await c.env.DB.prepare(
    `SELECT i.id, i.code, i.owner_user_id, u.username AS owner_username, i.uses, i.max_uses, i.expires_at, i.disabled, i.created_at
       FROM invite_codes i LEFT JOIN users u ON u.id = i.owner_user_id
      ORDER BY (i.owner_user_id IS NOT NULL), i.created_at DESC LIMIT 500`,
  ).all();
  return c.json({ items: r.results });
});

// GET /api/admin/limits, PUT /api/admin/limits { scan?, chat?, voice?, plan_regen?, recipe? } (null = back to limits.json)
admin.get("/api/admin/limits", requireAdmin, async (c) => c.json(await allLimits(c.env)));

const limitValue = z.number().int().min(0).max(10_000).nullable().optional();
admin.put("/api/admin/limits", requireAdmin, async (c) => {
  const input = await body(c, z.object(Object.fromEntries(METRICS.map((m) => [m, limitValue]))).strict());
  const { overrides } = await allLimits(c.env);
  const next: Record<string, number> = { ...overrides } as Record<string, number>;
  for (const m of METRICS) {
    const v = (input as Record<string, number | null | undefined>)[m];
    if (v === null) delete next[m];
    else if (v !== undefined) next[m] = v;
  }
  if (Object.keys(next).length) await setSetting(c.env, "limits", JSON.stringify(next));
  else await deleteSetting(c.env, "limits");
  return c.json(await allLimits(c.env));
});

/** 8.37: the Users table's page size (and the most `limit` may ask for). */
export const ADMIN_USERS_PAGE = 100;

/**
 * 8.37: one page of users (newest first) with their 7-day counts and `last_active`, in ONE
 * statement: the page first, then each count grouped over the page's ids only.
 * ?1 = 7 days ago, ?2 = the q pattern or NULL, ?3 = q as an id or NULL, ?4 = cursor or NULL,
 * ?5 = page size + 1 (one extra row says whether there is a next page).
 */
export const ADMIN_USERS_SQL = `WITH page AS (
    SELECT u.id, u.email, u.username, u.created_at, u.last_seen_at, u.is_admin
      FROM users u
     WHERE u.deleted_at IS NULL
       AND (?2 IS NULL OR u.email LIKE ?2 ESCAPE '\\' OR u.username LIKE ?2 ESCAPE '\\' OR u.id = ?3)
       AND (?4 IS NULL OR (u.created_at, u.id) < (SELECT c.created_at, c.id FROM users c WHERE c.id = ?4))
     ORDER BY u.created_at DESC, u.id DESC
     LIMIT ?5),
  xp AS (SELECT user_id, SUM(amount) AS xp FROM xp_events WHERE user_id IN (SELECT id FROM page) GROUP BY user_id),
  tk AS (SELECT user_id, SUM(completed_at > ?1) AS n, MAX(completed_at) AS last FROM task_completions
          WHERE status = 'done' AND user_id IN (SELECT id FROM page) GROUP BY user_id),
  wk AS (SELECT user_id, SUM(ended_at IS NOT NULL AND started_at > ?1) AS n, MAX(COALESCE(ended_at, started_at)) AS last FROM workouts
          WHERE user_id IN (SELECT id FROM page) GROUP BY user_id),
  sc AS (SELECT user_id, SUM(created_at > ?1) AS n, MAX(created_at) AS last FROM scans
          WHERE user_id IN (SELECT id FROM page) GROUP BY user_id),
  fc AS (SELECT user_id, SUM(ended_at IS NOT NULL AND started_at > ?1) AS n, MAX(COALESCE(ended_at, started_at)) AS last FROM focus_sessions
          WHERE user_id IN (SELECT id FROM page) GROUP BY user_id),
  ch AS (SELECT user_id, MAX(created_at) AS last FROM coach_messages
          WHERE role = 'user' AND user_id IN (SELECT id FROM page) GROUP BY user_id)
SELECT p.id, p.email, p.username, p.created_at, p.last_seen_at, p.is_admin,
       COALESCE(xp.xp, 0) AS xp,
       COALESCE(tk.n, 0) AS tasks_7d, COALESCE(wk.n, 0) AS workouts_7d, COALESCE(sc.n, 0) AS scans_7d, COALESCE(fc.n, 0) AS focus_7d,
       NULLIF(MAX(COALESCE(p.last_seen_at, ''), COALESCE(tk.last, ''), COALESCE(wk.last, ''), COALESCE(sc.last, ''), COALESCE(fc.last, ''), COALESCE(ch.last, '')), '') AS last_active
  FROM page p
  LEFT JOIN xp ON xp.user_id = p.id
  LEFT JOIN tk ON tk.user_id = p.id
  LEFT JOIN wk ON wk.user_id = p.id
  LEFT JOIN sc ON sc.user_id = p.id
  LEFT JOIN fc ON fc.user_id = p.id
  LEFT JOIN ch ON ch.user_id = p.id
 ORDER BY p.created_at DESC, p.id DESC`;

type AdminUserRow = {
  id: string;
  email: string;
  username: string | null;
  created_at: string;
  last_seen_at: string | null;
  is_admin: number;
  xp: number;
  tasks_7d: number;
  workouts_7d: number;
  scans_7d: number;
  focus_7d: number;
  last_active: string | null;
};

// GET /api/admin/users?q=&cursor=&limit= → id, email, username, created, last_seen, xp; 8.37 adds last_active (latest of last seen, a task done, a workout, a scan, a focus session, a chat message), tasks_7d (tasks done), workouts_7d (finished), scans_7d (made, deleted ones too), focus_7d (sessions ended), and next_cursor (null on the last page). Newest first, 100 a page.
admin.get("/api/admin/users", requireAdmin, async (c) => {
  const input = query(c, z.object({ q: z.string().max(100).optional(), cursor: qp.cursor(), limit: qp.limit(ADMIN_USERS_PAGE, ADMIN_USERS_PAGE) }));
  const q = (input.q ?? "").trim().toLowerCase();
  const limit = input.limit;
  const like = q ? `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%` : null;
  const r = await c.env.DB.prepare(ADMIN_USERS_SQL)
    .bind(new Date(Date.now() - 7 * 86_400_000).toISOString(), like, q ? q.toUpperCase() : null, input.cursor ?? null, limit + 1)
    .all<AdminUserRow>();
  const rows = r.results.slice(0, limit);
  return c.json({
    items: rows.map((u) => ({
      id: u.id,
      email: u.email,
      username: u.username,
      created_at: u.created_at,
      last_seen_at: u.last_seen_at,
      last_active: u.last_active,
      is_admin: u.is_admin === 1,
      xp: u.xp,
      rank_name: rankFor(u.xp).rank_name,
      tasks_7d: u.tasks_7d,
      workouts_7d: u.workouts_7d,
      scans_7d: u.scans_7d,
      focus_7d: u.focus_7d,
    })),
    next_cursor: r.results.length > limit ? rows[rows.length - 1]!.id : null,
  });
});

// POST /api/admin/users/:id/admin { admin?: bool } (default true)
admin.post("/api/admin/users/:id/admin", requireAdmin, async (c) => {
  const raw = (await c.req.text()).trim();
  let parsed: unknown = {};
  try {
    parsed = raw ? JSON.parse(raw) : {};
  } catch {
    return fail(c, "validation_failed", "The body must be JSON.");
  }
  const input = check(z.object({ admin: z.boolean().optional() }).strict(), parsed);
  const on = input.admin !== false;
  const r = await c.env.DB.prepare("UPDATE users SET is_admin = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL RETURNING id")
    .bind(on ? 1 : 0, nowIso(), c.req.param("id"))
    .first();
  if (!r) return fail(c, "not_found", "No such user.");
  return c.json({ id: c.req.param("id"), is_admin: on });
});

// POST /api/admin/notifications/test-email { to } — ONE email through the notifications path
// (§4.14 email fallback), logged in `notifications`. Resend's answer is returned as is.
admin.post("/api/admin/notifications/test-email", requireAdmin, async (c) => {
  const input = await body(c, z.object({ to: z.string().trim().toLowerCase().email().max(254) }).strict());
  const env = c.env;
  let userId: string | null = null;
  try {
    userId = c.get("userId") ?? null;
  } catch {
    userId = null;
  }
  const text = "Test notification from Confidence: the notifications path works.";
  const r = await deliver(env, { user_id: null, email: input.to, subs: [] }, { kind: "test", title: "Confidence test notification", body: text });
  const now = nowIso();
  const id = ulid();
  await env.DB.prepare(
    `INSERT INTO notifications (id, user_id, kind, scheduled_for, sent_at, channel, error, body, provider_id, to_address, created_at, updated_at)
     VALUES (?, ?, 'test', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, userId, now, r.ok ? now : null, r.channel, r.error, text, r.provider_id, input.to, now, now)
    .run();
  return c.json({ notification_id: id, sent: r.ok, channel: r.channel, provider_id: r.provider_id, error: r.error, resend_message: r.error_detail ?? null });
});
