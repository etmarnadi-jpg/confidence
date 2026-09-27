// XP events, streaks, quest progress and badges (§6.2–§6.4). All the D1 side;
// the formulas live in xp.ts / quest-pick.ts (pure, unit-tested).
import type { Env } from "../env";
import { nowIso, ulid } from "./ids";
import { EMPTY_STREAK, rankFor, rebuildStreak, recordActiveDay, XP, type StreakState } from "./xp";
import { addDays } from "./dates";
import { BADGES, QUESTS, type BadgeDef } from "./seed";
import { joinWeekTarget, pickWeeklyQuests } from "./quest-pick";
import { joinedOn } from "./calendar";
import { existingTables } from "./db";

export type XpKind = "task" | "workout" | "focus" | "focus_break" | "scan" | "quest" | "streak" | "challenge" | "badge";

/** Inserts one XP event; the UNIQUE (user, kind, ref) key makes a repeat award 0. */
export async function awardXp(env: Env, userId: string, kind: XpKind, refId: string, amount: number): Promise<number> {
  if (amount <= 0) return 0;
  const now = nowIso();
  const r = await env.DB.prepare(
    `INSERT INTO xp_events (id, user_id, amount, kind, ref_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, kind, ref_id) DO NOTHING`,
  )
    .bind(ulid(), userId, amount, kind, refId, now, now)
    .run();
  return (r.meta.changes ?? 0) > 0 ? amount : 0;
}

// ------------------------------------------------------------------ daily XP caps (8.33, FIX-SPEC A1)

/** XP payments a day, per kind, that 8.33 caps (user-made tasks, workouts, breathing sessions). */
export const DAILY_XP_CAPS = { task: 5, workout: 2, breathing: 3 } as const;
export type CappedKind = keyof typeof DAILY_XP_CAPS;

/**
 * Takes one of the day's XP slots for `kind` on the user's local `date`, for `refId`
 * (what is paid for). One statement: the row goes in only while fewer than the cap
 * exist for that day. True when a slot was taken. The rows outlive what they count,
 * so deleting a task or a workout gives no slot back; the same ref never takes two.
 */
export async function takeXpSlot(env: Env, userId: string, kind: CappedKind, date: string, refId: string): Promise<boolean> {
  const r = await env.DB.prepare(
    `INSERT INTO xp_caps (id, user_id, kind, date, ref_id, created_at)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6
      WHERE (SELECT COUNT(*) FROM xp_caps WHERE user_id = ?2 AND kind = ?3 AND date = ?4) < ?7
     ON CONFLICT(user_id, kind, ref_id) DO NOTHING`,
  )
    .bind(ulid(), userId, kind, date, refId, nowIso(), DAILY_XP_CAPS[kind])
    .run();
  return (r.meta.changes ?? 0) > 0;
}

/**
 * R1-5: claims "this library task was paid on this day" for the user. True the first time
 * (then the task's XP is paid), false after (a re-planned copy of a task paid today, or
 * the same task ticked again). The row outlives the task, like the 8.33 slots.
 */
export async function claimTaskKey(env: Env, userId: string, date: string, taskKey: string): Promise<boolean> {
  const r = await env.DB.prepare(
    `INSERT INTO xp_caps (id, user_id, kind, date, ref_id, created_at) VALUES (?, ?, 'task_key', ?, ?, ?)
     ON CONFLICT(user_id, kind, ref_id) DO NOTHING`,
  )
    .bind(ulid(), userId, date, `${date}:${taskKey}`, nowIso())
    .run();
  return (r.meta.changes ?? 0) > 0;
}

/**
 * The XP event ref for a completed quest. A custom quest pays its 150 XP at most once
 * per user, week and metric, even if it is removed and made again (8.33): its ref is
 * "custom:<week_start>:<metric>", so a repeat is the same unique key and pays 0.
 */
export function questRef(q: { id: string; custom_title: string | null; metric: string }, weekStart: string): string {
  return q.custom_title !== null ? `custom:${weekStart}:${q.metric}` : q.id;
}

export async function xpTotal(env: Env, userId: string): Promise<number> {
  const r = await env.DB.prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM xp_events WHERE user_id = ?")
    .bind(userId)
    .first<{ total: number }>();
  return r?.total ?? 0;
}

// ------------------------------------------------------------------ streaks

export async function loadStreak(env: Env, userId: string): Promise<StreakState> {
  const r = await env.DB.prepare(
    "SELECT current, longest, last_active_date, freeze_available_week, freezes_used FROM streaks WHERE user_id = ?",
  )
    .bind(userId)
    .first<StreakState>();
  return r ?? { ...EMPTY_STREAK };
}

export async function saveStreak(env: Env, userId: string, s: StreakState): Promise<void> {
  await saveStreakStmt(env, userId, s).run();
}

/** The upsert of a user's streak row, for a batch (R3: the freeze writes it with its calendar row). */
export function saveStreakStmt(env: Env, userId: string, s: StreakState): D1PreparedStatement {
  const now = nowIso();
  return env.DB.prepare(
    `INSERT INTO streaks (id, user_id, current, longest, last_active_date, freeze_available_week, freezes_used, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET current = excluded.current, longest = excluded.longest,
       last_active_date = excluded.last_active_date, freeze_available_week = excluded.freeze_available_week,
       freezes_used = excluded.freezes_used, updated_at = excluded.updated_at`,
  ).bind(ulid(), userId, s.current, s.longest, s.last_active_date, s.freeze_available_week, s.freezes_used, now, now);
}

/**
 * A task was done on `day`. Moves the streak and pays the streak-day XP (20,
 * once per day; ref = the date). Returns the XP paid and the new state.
 */
export async function markActiveDay(env: Env, userId: string, day: string): Promise<{ xp: number; streak: StreakState }> {
  const before = await loadStreak(env, userId);
  if (before.last_active_date && day < before.last_active_date) {
    // BH-13: an earlier day was completed late: rebuild from the done days and freezes
    // (the last 400 days; a longer streak keeps its stored numbers). The late day pays
    // its streak-day XP like any active day (once per date).
    const from = addDays(day, -400);
    const r = await env.DB.prepare(
      `SELECT date FROM task_completions WHERE user_id = ?1 AND status = 'done' AND date >= ?2
       UNION SELECT date FROM streak_freezes WHERE user_id = ?1 AND date >= ?2`,
    )
      .bind(userId, from)
      .all<{ date: string }>();
    const state = rebuildStreak(before, [...r.results.map((x) => x.date), day]);
    if (state.current !== before.current || state.longest !== before.longest) await saveStreak(env, userId, state);
    const xp = await awardXp(env, userId, "streak", day, XP.streak);
    return { xp, streak: state };
  }
  const { state, changed } = recordActiveDay(before, day);
  if (!changed) return { xp: 0, streak: before };
  await saveStreak(env, userId, state);
  const xp = await awardXp(env, userId, "streak", day, XP.streak);
  return { xp, streak: state };
}

// ------------------------------------------------------------------ quests

export interface QuestRow {
  id: string;
  quest_key: string;
  week_start: string;
  progress: number;
  target: number;
  xp: number;
  metric: string;
  completed_at: string | null;
  removed: number;
  custom_title: string | null;
}

/** Gives the user this week's three quests the first time the week is touched (R2-3: the join week's targets scaled to its days left). */
export async function ensureQuests(env: Env, userId: string, weekStart: string, goals: string[]): Promise<void> {
  const has = await env.DB.prepare("SELECT 1 AS x FROM quest_progress WHERE user_id = ? AND week_start = ? LIMIT 1")
    .bind(userId, weekStart)
    .first();
  if (has) return;
  const picked = pickWeeklyQuests(QUESTS, goals, `${userId}:${weekStart}`);
  const now = nowIso();
  // R2-3: the join week's targets fit the days left in it.
  const who = await env.DB.prepare("SELECT created_at, timezone FROM users WHERE id = ?").bind(userId).first<{ created_at: string | null; timezone: string | null }>();
  const firstDay = who ? joinedOn(who.created_at, who.timezone || "UTC") : null;
  const rows = picked.map((q) => ({ id: ulid(), key: q.key, metric: q.metric, target: joinWeekTarget(q.target, weekStart, firstDay), xp: q.xp }));
  await env.DB.prepare(
    `INSERT INTO quest_progress (id, user_id, quest_key, week_start, progress, completed_at, removed, custom_title, metric, target, xp, created_at, updated_at)
     SELECT json_extract(value, '$.id'), ?1, json_extract(value, '$.key'), ?2, 0, NULL, 0, NULL,
            json_extract(value, '$.metric'), json_extract(value, '$.target'), json_extract(value, '$.xp'), ?3, ?3
       FROM json_each(?4) WHERE true
     ON CONFLICT(user_id, quest_key, week_start) DO NOTHING`,
  )
    .bind(userId, weekStart, now, JSON.stringify(rows))
    .run();
}

export interface QuestAdvance {
  key: string;
  title: string;
  progress: number;
  target: number;
  completed: boolean;
  xp_awarded: number;
}

/** +1 on every active quest of the week whose metric is in `metrics`; completes and pays those that reach target. */
export async function advanceQuests(env: Env, userId: string, weekStart: string, metrics: string[], moved?: string[]): Promise<QuestAdvance[]> {
  if (!metrics.length) return [];
  const now = nowIso();
  const marks = metrics.map(() => "?").join(", ");
  const [qr] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE quest_progress SET progress = progress + 1,
              completed_at = CASE WHEN progress + 1 >= target THEN ? ELSE NULL END, updated_at = ?
        WHERE user_id = ? AND week_start = ? AND removed = 0 AND completed_at IS NULL AND metric IN (${marks})
        RETURNING id, quest_key, progress, target, xp, custom_title, completed_at, metric`,
    ).bind(now, now, userId, weekStart, ...metrics),
    // §4.12: the same events move this week's active challenges (either side).
    env.DB.prepare(
      `UPDATE challenges SET creator_progress = creator_progress + (creator_id = ?1),
              opponent_progress = opponent_progress + (opponent_id = ?1), updated_at = ?2
        WHERE (creator_id = ?1 OR opponent_id = ?1) AND status = 'active' AND week_start = ?3
          AND metric IN (SELECT value FROM json_each(?4))`,
    ).bind(userId, now, weekStart, JSON.stringify(metrics)),
  ]);
  const r = { results: (qr?.results ?? []) as QuestRow[] };
  const out: QuestAdvance[] = [];
  for (const q of r.results) {
    moved?.push(q.id); // R2-7: the quest ids this event moved (an untick moves them back)
    const done = q.completed_at !== null;
    const xp = done ? await awardXp(env, userId, "quest", questRef(q, weekStart), q.xp) : 0;
    out.push({
      key: q.quest_key,
      title: q.custom_title ?? QUESTS.find((d) => d.key === q.quest_key)?.title ?? q.quest_key,
      progress: q.progress,
      target: q.target,
      completed: done,
      xp_awarded: xp,
    });
  }
  return out;
}

// ------------------------------------------------------------------ badges

let tablesCache: { at: number; names: Set<string> } | null = null;
async function tables(env: Env): Promise<Set<string>> {
  if (tablesCache && Date.now() - tablesCache.at < 300_000) return tablesCache.names;
  const names = await existingTables(env.DB);
  tablesCache = { at: Date.now(), names };
  return names;
}

/** Every count a badge rule can ask for, in one query. Tables from later phases count 0 until they exist. */
async function badgeCounts(env: Env, userId: string): Promise<Record<string, number>> {
  const t = await tables(env);
  const parts: string[] = [
    `(SELECT COUNT(*) FROM xp_events WHERE user_id = ?1 AND kind = 'task') AS task`,
    `(SELECT COUNT(*) FROM xp_events e JOIN task_completions tc ON tc.id = e.ref_id JOIN plan_tasks pt ON pt.id = tc.plan_task_id
       WHERE e.user_id = ?1 AND e.kind = 'task' AND pt.kind = 'social') AS social_task`,
    `(SELECT COUNT(*) FROM xp_events e JOIN task_completions tc ON tc.id = e.ref_id JOIN plan_tasks pt ON pt.id = tc.plan_task_id
       WHERE e.user_id = ?1 AND e.kind = 'task' AND pt.goal = 'fitness') AS fitness_task`,
    `(SELECT COUNT(*) FROM xp_events WHERE user_id = ?1 AND kind = 'workout') AS workout`,
    `(SELECT COUNT(*) FROM xp_events WHERE user_id = ?1 AND kind = 'focus') AS focus`,
    `(SELECT COUNT(*) FROM xp_events WHERE user_id = ?1 AND kind = 'quest') AS quest`,
    `(SELECT COUNT(*) FROM journal_entries WHERE user_id = ?1) AS journal`,
    `(SELECT COALESCE(MAX(longest), 0) FROM streaks WHERE user_id = ?1) AS streak`,
    `(SELECT COALESCE(SUM(amount), 0) FROM xp_events WHERE user_id = ?1) AS xp`,
  ];
  if (t.has("scans")) {
    parts.push(`(SELECT COUNT(*) FROM scans WHERE user_id = ?1 AND kind = 'physique' AND deleted_at IS NULL) AS physique_scan`);
    parts.push(`(SELECT COALESCE(MAX(CAST(json_extract(result, '$.score') AS REAL)), 0) FROM scans WHERE user_id = ?1 AND kind = 'outfit') AS outfit_best`);
  }
  if (t.has("voice_sessions")) parts.push(`(SELECT COUNT(*) FROM voice_sessions WHERE user_id = ?1) AS voice`);
  if (t.has("friendships")) parts.push(`(SELECT COUNT(*) FROM friendships WHERE user_id = ?1 AND status = 'accepted') AS friend`);
  const r = await env.DB.prepare(`SELECT ${parts.join(", ")}`).bind(userId).first<Record<string, number>>();
  return r ?? {};
}

export function badgeMet(b: BadgeDef, c: Record<string, number>): boolean {
  const rule = b.rule;
  switch (rule.kind) {
    case "count":
      return (c[rule.event] ?? 0) >= rule.n;
    case "streak":
      return (c.streak ?? 0) >= rule.n;
    case "scan_score":
      return (c[`${rule.scan}_best`] ?? 0) >= rule.min;
    case "level":
      return rankFor(c.xp ?? 0).level >= rule.n;
  }
}

/** §6.4: evaluated after every event. Pays 50 XP per new badge (which may earn a level badge: checked twice). */
export async function checkBadges(env: Env, userId: string): Promise<{ key: string; name: string; xp_awarded: number }[]> {
  const earnedRows = await env.DB.prepare("SELECT badge_key FROM user_badges WHERE user_id = ?").bind(userId).all<{ badge_key: string }>();
  const earned = new Set(earnedRows.results.map((r) => r.badge_key));
  const out: { key: string; name: string; xp_awarded: number }[] = [];
  for (let pass = 0; pass < 2; pass++) {
    const open = BADGES.filter((b) => !earned.has(b.key));
    if (!open.length) break;
    const counts = await badgeCounts(env, userId);
    const newly = open.filter((b) => badgeMet(b, counts));
    if (!newly.length) break;
    for (const b of newly) {
      const now = nowIso();
      const ins = await env.DB.prepare(
        `INSERT INTO user_badges (id, user_id, badge_key, earned_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, badge_key) DO NOTHING`,
      )
        .bind(ulid(), userId, b.key, now, now, now)
        .run();
      earned.add(b.key);
      if ((ins.meta.changes ?? 0) === 0) continue;
      const xp = await awardXp(env, userId, "badge", b.key, XP.badge);
      out.push({ key: b.key, name: b.name, xp_awarded: xp });
    }
  }
  return out;
}
