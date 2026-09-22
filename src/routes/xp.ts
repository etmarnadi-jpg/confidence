import { Hono } from "hono";
import { z } from "zod";
import { q, query } from "../lib/validate";
import type { AppEnv } from "../env";
import { gate } from "../lib/gate";
import { fail } from "../lib/errors";
import { loadStreak, saveStreak, xpTotal } from "../lib/progress";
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
  await saveStreak(c.env, u.id, r.state);
  return c.json({ ...streakOut(r.state, today), frozen_date: r.state.last_active_date });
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
