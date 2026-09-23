import { Hono } from "hono";
import { z } from "zod";
import { q, query } from "../lib/validate";
import type { AppEnv } from "../env";
import { gate } from "../lib/gate";
import { fail } from "../lib/errors";
import { loadStreak, saveStreakStmt, xpTotal } from "../lib/progress";
import { nowIso, ulid } from "../lib/ids";
import { applyFreeze, currentStreak, freezeAvailable, RANKS, rankFor } from "../lib/xp";
import { BADGES } from "../lib/seed";
import { todayFor, userCtx } from "../lib/plans";

export const xp = new Hono<AppEnv>();
gate(xp, "/api/xp", "/api/streak", "/api/badges");

xp.get("/api/xp", async (c) => {
  const r = rankFor(await xpTotal(c.env, c.get("userId")));
  return c.json({
    total: r.total,
    level: r.level,
    rank_name: r.rank_name,
    motto: r.motto,
    next_rank: r.next_rank,
    xp_to_next: r.xp_to_next,
    pct: r.pct,
    ranks: RANKS.map((k) => ({ ...k, reached: r.total >= k.min_xp, current: k.level === r.level })),
  });
});

// GET /api/xp/events?limit=50&cursor=<id> → { items, next_cursor }, newest first
xp.get("/api/xp/events", async (c) => {
  const { limit, cursor } = query(c, z.object({ limit: q.limit(50, 200), cursor: q.cursor() }));
  const r = await c.env.DB.prepare(
    `SELECT id, amount, kind, ref_id, created_at FROM xp_events WHERE user_id = ? ${cursor ? "AND id < ?" : ""}
      ORDER BY id DESC LIMIT ?`,
  )
    .bind(...(cursor ? [c.get("userId"), cursor, limit + 1] : [c.get("userId"), limit + 1]))
    .all<{ id: string }>();
  const items = r.results.slice(0, limit);
  return c.json({ items, next_cursor: r.results.length > limit ? items[items.length - 1]!.id : null });
});

const streakOut = (s: Awaited<ReturnType<typeof loadStreak>>, today: string) => ({
  current: currentStreak(s, today),
  longest: s.longest,
  last_active_date: s.last_active_date,
  freeze_available: freezeAvailable(s, today),
  freezes_used: s.freezes_used,
});

xp.get("/api/streak", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  return c.json(streakOut(await loadStreak(c.env, u.id), todayFor(u)));
});

// POST /api/streak/freeze → this week's freeze covers yesterday; 409 if none left or nothing to cover
xp.post("/api/streak/freeze", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const today = todayFor(u);
  const s = await loadStreak(c.env, u.id);
  const r = applyFreeze(s, today);
  if (!r.ok) {
    return r.reason === "no_freeze_left"
      ? fail(c, "no_freeze_left", "This week's streak freeze is already used.")
      : fail(c, "nothing_to_freeze", "There is no missed day to cover: a freeze covers yesterday when the day before was active.");
  }
  // R3: the covered day (yesterday) goes into streak_freezes in the same batch, for the calendar.
  await c.env.DB.batch([
    saveStreakStmt(c.env, u.id, r.state),
    c.env.DB.prepare("INSERT INTO streak_freezes (id, user_id, date, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, date) DO NOTHING").bind(
      ulid(),
      u.id,
      r.state.last_active_date,
      nowIso(),
    ),
  ]);
  return c.json({ ...streakOut(r.state, today), frozen_date: r.state.last_active_date });
});

// GET /api/streak/calendar?month=YYYY-MM (Phase A, R3) → every day of the month: tasks done, active, frozen
const monthQuery = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use a month like 2026-09.").optional() });
xp.get("/api/streak/calendar", async (c) => {
  const { month: asked } = query(c, monthQuery);
  const u = await userCtx(c.env, c.get("userId"));
  const today = todayFor(u);
  const month = asked ?? today.slice(0, 7);
  const first = `${month}-01`;
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const last = `${month}-${String(days).padStart(2, "0")}`;
  const [done, frozen] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT date, COUNT(*) AS n FROM task_completions WHERE user_id = ? AND status = 'done' AND date BETWEEN ? AND ? GROUP BY date").bind(u.id, first, last),
    c.env.DB.prepare("SELECT date FROM streak_freezes WHERE user_id = ? AND date BETWEEN ? AND ?").bind(u.id, first, last),
  ]);
  const n = new Map(((done?.results ?? []) as { date: string; n: number }[]).map((r) => [r.date, r.n]));
  const f = new Set(((frozen?.results ?? []) as { date: string }[]).map((r) => r.date));
  return c.json({
    month,
    days: Array.from({ length: days }, (_, i) => {
      const date = `${month}-${String(i + 1).padStart(2, "0")}`;
      const tasksDone = date > today ? 0 : (n.get(date) ?? 0);
      return { date, tasks_done: tasksDone, active: tasksDone >= 1, frozen: f.has(date) };
    }),
  });
});

xp.get("/api/badges", async (c) => {
  const r = await c.env.DB.prepare("SELECT badge_key, earned_at FROM user_badges WHERE user_id = ?").bind(c.get("userId")).all<{ badge_key: string; earned_at: string }>();
  const earned = new Map(r.results.map((x) => [x.badge_key, x.earned_at]));
  return c.json({
    items: BADGES.map((b) => ({ key: b.key, name: b.name, description: b.description, category: b.category, earned_at: earned.get(b.key) ?? null })),
    earned: earned.size,
    total: BADGES.length,
  });
});
