// §4.15 Admin: `Authorization: Bearer <ADMIN_TOKEN>` or a session whose user is an admin.
import { Hono, type MiddlewareHandler } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { fail } from "../lib/errors";
import { safeEqual } from "../lib/crypto";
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

export const admin = new Hono<AppEnv>();

const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const h = c.req.header("authorization") ?? "";
  const bearer = h.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : "";
  if (c.env.ADMIN_TOKEN && bearer && safeEqual(bearer, c.env.ADMIN_TOKEN)) return next();
  const s = await readSession(c);
  if (!s) return fail(c, "unauthorized", "Please sign in.");
  c.set("user", s.user);
  c.set("sessionId", s.sessionId);
  c.set("userId", s.user.id);
  const isAdmin = s.user.is_admin === 1 || adminEmails().includes(s.user.email.toLowerCase());
  if (!isAdmin) return fail(c, "forbidden", "Admin only.");
  return next();
};
admin.use("/api/admin", requireAdmin);
admin.use("/api/admin/*", requireAdmin);

admin.get("/api/admin/overview", async (c) => {
  const env = c.env;
  const now = Date.now();
  const dayStart = new Date(now).toISOString().slice(0, 10) + "T00:00:00.000Z";
  const since = (ms: number) => new Date(now - ms).toISOString();
  const [counts, calls, text, vision, invite] = await Promise.all([
    env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL) AS users,
              (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL AND created_at > ?1) AS signups_7d,
              (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL AND last_seen_at > ?2) AS active_today,
              (SELECT COUNT(*) FROM scans WHERE created_at >= ?3) AS scans_today,
              (SELECT COUNT(*) FROM coach_messages WHERE role = 'user' AND created_at >= ?3) AS chat_today,
              (SELECT COALESCE(SUM(length(bytes)), 0) FROM photos) AS photo_bytes,
              (SELECT COUNT(*) FROM photos) AS photos_count,
              (SELECT COUNT(DISTINCT user_id) FROM photos) AS users_with_photos`,
    )
      .bind(since(7 * 86_400_000), since(86_400_000), dayStart)
      .first<Record<string, number>>(),
    env.DB.prepare("SELECT ok, ms FROM model_calls WHERE created_at > ? ORDER BY ms").bind(since(86_400_000)).all<{ ok: number; ms: number }>(),
    pingModel(env, "text"),
    pingModel(env, "vision"),
    inviteOnly(env),
  ]);
  const ok = calls.results.filter((x) => x.ok === 1);
  const p50 = ok.length ? ok[Math.floor((ok.length - 1) / 2)]!.ms : null;
  return c.json({
    users: counts?.users ?? 0,
    signups_7d: counts?.signups_7d ?? 0,
    active_today: counts?.active_today ?? 0,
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
admin.patch("/api/admin/settings", async (c) => {
  const input = await body(c, z.object({ invite_only: z.boolean().optional() }).strict());
  if (input.invite_only !== undefined) await setSetting(c.env, "invite_only", input.invite_only ? "1" : "0");
  return c.json({ invite_only: await inviteOnly(c.env) });
});

// POST /api/admin/invites { max_uses, expires_at? } → code
admin.post("/api/admin/invites", async (c) => {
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
admin.get("/api/admin/invites", async (c) => {
  const r = await c.env.DB.prepare(
    `SELECT i.id, i.code, i.owner_user_id, u.username AS owner_username, i.uses, i.max_uses, i.expires_at, i.disabled, i.created_at
       FROM invite_codes i LEFT JOIN users u ON u.id = i.owner_user_id
      ORDER BY (i.owner_user_id IS NOT NULL), i.created_at DESC LIMIT 500`,
  ).all();
  return c.json({ items: r.results });
});

// GET /api/admin/limits, PUT /api/admin/limits { scan?, chat?, voice?, plan_regen?, recipe? } (null = back to limits.json)
admin.get("/api/admin/limits", async (c) => c.json(await allLimits(c.env)));

const limitValue = z.number().int().min(0).max(10_000).nullable().optional();
admin.put("/api/admin/limits", async (c) => {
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

// GET /api/admin/users?q= → id, email, username, created, last_seen, xp
admin.get("/api/admin/users", async (c) => {
  const input = query(c, z.object({ q: z.string().max(100).optional(), limit: qp.limit(50, 200) }));
  const q = (input.q ?? "").trim().toLowerCase();
  const limit = input.limit;
  const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  const r = await c.env.DB.prepare(
    `SELECT u.id, u.email, u.username, u.created_at, u.last_seen_at, u.is_admin,
            (SELECT COALESCE(SUM(amount), 0) FROM xp_events e WHERE e.user_id = u.id) AS xp
       FROM users u WHERE u.deleted_at IS NULL ${q ? "AND (u.email LIKE ?1 ESCAPE '\\' OR u.username LIKE ?1 ESCAPE '\\' OR u.id = ?2)" : ""}
      ORDER BY u.created_at DESC LIMIT ${q ? "?3" : "?1"}`,
  )
    .bind(...(q ? [like, q.toUpperCase(), limit] : [limit]))
    .all<{ id: string; email: string; username: string | null; created_at: string; last_seen_at: string | null; is_admin: number; xp: number }>();
  return c.json({
    items: r.results.map((u) => ({
      id: u.id,
      email: u.email,
      username: u.username,
      created_at: u.created_at,
      last_seen_at: u.last_seen_at,
      is_admin: u.is_admin === 1,
      xp: u.xp,
      rank_name: rankFor(u.xp).rank_name,
    })),
  });
});

// POST /api/admin/users/:id/admin { admin?: bool } (default true)
admin.post("/api/admin/users/:id/admin", async (c) => {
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
admin.post("/api/admin/notifications/test-email", async (c) => {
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
