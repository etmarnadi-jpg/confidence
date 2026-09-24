import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { gate } from "../lib/gate";
import { ApiError, fail } from "../lib/errors";
import { nowIso, ulid } from "../lib/ids";
import { body, check } from "../lib/validate";
import { ensureQuests, type QuestRow } from "../lib/progress";
import { QUEST_BY_KEY } from "../lib/seed";
import { mondayOf, todayFor, userCtx } from "../lib/plans";

export const quests = new Hono<AppEnv>();
gate(quests, "/api/quests");

export const MAX_ACTIVE_QUESTS = 6;
const METRICS = ["conversations", "workouts", "evening_reviews", "focus_sessions", "scans", "tasks", "breathing"] as const;

async function weekQuests(c: { env: AppEnv["Bindings"] }, userId: string, weekStart: string) {
  const r = await c.env.DB.prepare(
    `SELECT id, quest_key, week_start, progress, target, xp, metric, completed_at, removed, custom_title FROM quest_progress
      WHERE user_id = ? AND week_start = ? AND removed = 0 ORDER BY created_at, id`,
  )
    .bind(userId, weekStart)
    .all<QuestRow>();
  return r.results.map((q) => {
    const def = QUEST_BY_KEY.get(q.quest_key);
    return {
      key: q.quest_key,
      title: q.custom_title ?? def?.title ?? q.quest_key,
      description: def?.description ?? null,
      metric: q.metric,
      target: q.target,
      progress: Math.min(q.progress, q.target),
      xp: q.xp,
      completed_at: q.completed_at,
      custom: q.custom_title !== null,
    };
  });
}

quests.get("/api/quests", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const weekStart = mondayOf(todayFor(u));
  await ensureQuests(c.env, u.id, weekStart, u.goals);
  return c.json({ week_start: weekStart, items: await weekQuests(c, u.id, weekStart), max_active: MAX_ACTIVE_QUESTS });
});

// POST /api/quests { quest_key } | { custom_title, metric, target } — at most 6 active. A custom quest's target is 3 to 100 (8.33) and it pays its 150 XP at most once per week and metric, even if removed and made again.
quests.post("/api/quests", async (c) => {
  // One schema or the other, picked by the body's shape, so a field error names its field
  // (a zod union would answer only "Invalid input").
  const raw = await body(c, z.record(z.unknown()));
  const input = check(
    "quest_key" in raw
      ? z.object({ quest_key: z.string().min(1).max(64) }).strict()
      : // 8.33: a custom quest's target is 3 to 100 (a target of 1 was an XP loop, BH-01).
        z.object({ custom_title: z.string().trim().min(1).max(80), metric: z.enum(METRICS), target: z.number().int().min(3, "Pick a target of 3 or more.").max(100) }).strict(),
    raw,
  ) as { quest_key: string } | { custom_title: string; metric: (typeof METRICS)[number]; target: number };
  const env = c.env;
  const u = await userCtx(env, c.get("userId"));
  const weekStart = mondayOf(todayFor(u));
  await ensureQuests(env, u.id, weekStart, u.goals);
  const active = await env.DB.prepare("SELECT COUNT(*) AS n FROM quest_progress WHERE user_id = ? AND week_start = ? AND removed = 0")
    .bind(u.id, weekStart)
    .first<{ n: number }>();
  const now = nowIso();
  let key: string;
  if ("quest_key" in input) {
    const def = QUEST_BY_KEY.get(input.quest_key);
    if (!def) return fail(c, "not_found", "No such quest.");
    key = def.key;
    const cur = await env.DB.prepare("SELECT removed FROM quest_progress WHERE user_id = ? AND quest_key = ? AND week_start = ?")
      .bind(u.id, key, weekStart)
      .first<{ removed: number }>();
    if (cur && cur.removed === 0) return fail(c, "conflict", "That quest is already on this week.");
    if ((active?.n ?? 0) >= MAX_ACTIVE_QUESTS) return fail(c, "conflict", `At most ${MAX_ACTIVE_QUESTS} quests a week.`, { max_active: MAX_ACTIVE_QUESTS });
    await env.DB.prepare(
      `INSERT INTO quest_progress (id, user_id, quest_key, week_start, progress, completed_at, removed, custom_title, metric, target, xp, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, NULL, 0, NULL, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, quest_key, week_start) DO UPDATE SET removed = 0, updated_at = excluded.updated_at`,
    )
      .bind(ulid(), u.id, key, weekStart, def.metric, def.target, def.xp, now, now)
      .run();
  } else {
    if ((active?.n ?? 0) >= MAX_ACTIVE_QUESTS) return fail(c, "conflict", `At most ${MAX_ACTIVE_QUESTS} quests a week.`, { max_active: MAX_ACTIVE_QUESTS });
    key = `custom_${ulid().toLowerCase()}`;
    await env.DB.prepare(
      `INSERT INTO quest_progress (id, user_id, quest_key, week_start, progress, completed_at, removed, custom_title, metric, target, xp, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, NULL, 0, ?, ?, ?, 150, ?, ?)`,
    )
      .bind(ulid(), u.id, key, weekStart, input.custom_title, input.metric, input.target, now, now)
      .run();
  }
  const items = await weekQuests(c, u.id, weekStart);
  const item = items.find((q) => q.key === key);
  if (!item) throw new ApiError("server_error", "Quest not saved.");
  return c.json({ item, items }, 201);
});

// DELETE /api/quests/:key → removed from this week
quests.delete("/api/quests/:key", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const weekStart = mondayOf(todayFor(u));
  const r = await c.env.DB.prepare("UPDATE quest_progress SET removed = 1, updated_at = ? WHERE user_id = ? AND quest_key = ? AND week_start = ? AND removed = 0")
    .bind(nowIso(), u.id, c.req.param("key"), weekStart)
    .run();
  if (!(r.meta.changes ?? 0)) return fail(c, "not_found", "That quest is not on this week.");
  return c.json({ deleted: true, items: await weekQuests(c, u.id, weekStart) });
});
