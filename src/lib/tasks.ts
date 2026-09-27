// Loading and completing one plan task (§4.6 POST /api/tasks/:id/complete).
// Shared by the tasks route and by breathing sessions (§4.10), which complete
// the plan task they were started from.
import type { Env } from "../env";
import { ApiError } from "./errors";
import { nowIso, ulid } from "./ids";
import { mondayOf } from "./dates";
import { isEveningReview } from "./plan-shape";
import { taskOut, type TaskRow, type UserCtx } from "./plans";
import { advanceQuests, awardXp, checkBadges, claimTaskKey, ensureQuests, loadStreak, markActiveDay, takeXpSlot, xpTotal } from "./progress";
import { currentStreak, rankFor } from "./xp";

export const rankOut = (total: number) => {
  const r = rankFor(total);
  return { level: r.level, rank_name: r.rank_name, motto: r.motto, xp_total: r.total, next_rank: r.next_rank, xp_to_next: r.xp_to_next, pct: r.pct };
};

export async function loadTask(env: Env, userId: string, id: string): Promise<TaskRow> {
  const t = await env.DB.prepare(
    `SELECT pt.id, pt.plan_id, pt.date, pt.slot, pt.position, pt.title, pt.one_line, pt.why, pt.minutes, pt.xp, pt.icon, pt.kind,
            pt.goal, pt.task_key, pt.custom, pt.recurrence, pt.series_id, tc.status, j.body AS journal
       FROM plan_tasks pt
       LEFT JOIN task_completions tc ON tc.plan_task_id = pt.id AND tc.date = pt.date
       LEFT JOIN journal_entries j ON j.plan_task_id = pt.id AND j.date = pt.date
      WHERE pt.id = ? AND pt.user_id = ?`,
  )
    .bind(id, userId)
    .first<TaskRow>();
  if (!t) throw new ApiError("not_found", "No such task.");
  return t;
}

/**
 * A task can be ticked, unticked or skipped on its own day only (calendar K, 26 Sep 2026:
 * past days are the record, future days are look only). Before, a task could be ticked up
 * to 7 days back. The breathing session's `plan_task_id` follows the same rule.
 */
export function checkTaskDate(t: TaskRow, date: string | undefined, today: string) {
  if (date !== undefined && date !== t.date) throw new ApiError("validation_failed", `This task is for ${t.date}.`, { fields: ["date"] });
  if (t.date > today) throw new ApiError("validation_failed", "That day has not come yet. You can tick this off on the day.", { fields: ["date"] });
  if (t.date < today) throw new ApiError("validation_failed", "That day is over. Tasks can be ticked off only on their own day.", { fields: ["date"] });
}

/** Quest metrics a done task moves (§6.3). */
export function metricsFor(t: TaskRow): string[] {
  const m = ["tasks"];
  if (t.kind === "social") m.push("conversations");
  if (isEveningReview(t)) m.push("evening_reviews");
  if (t.kind === "breathing") m.push("breathing");
  return m;
}

export interface CompleteResult {
  task: ReturnType<typeof taskOut>;
  xp_awarded: number;
  xp_breakdown: { task: number; streak: number; quests: number; badges: number };
  xp_total: number;
  rank: ReturnType<typeof rankOut>;
  streak: number;
  quests_advanced: Awaited<ReturnType<typeof advanceQuests>>;
  badges_earned: Awaited<ReturnType<typeof checkBadges>>;
  level_up: boolean;
}

/**
 * Marks the task done (idempotent), pays its XP once, moves the streak, the
 * quests and the badges. `dropMetrics` leaves quest metrics out (a breathing
 * session moves the `breathing` quest itself, so the task must not move it too).
 */
export async function completeTask(
  env: Env,
  u: UserCtx,
  t: TaskRow,
  today: string,
  opts: { journal?: string; dropMetrics?: string[] } = {},
): Promise<CompleteResult> {
  const now = nowIso();
  const before = await xpTotal(env, u.id);
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `INSERT INTO task_completions (id, plan_task_id, user_id, date, status, completed_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'done', ?, ?, ?)
       ON CONFLICT(plan_task_id, date) DO UPDATE SET status = 'done', completed_at = COALESCE(task_completions.completed_at, excluded.completed_at), updated_at = excluded.updated_at
       RETURNING id`,
    ).bind(ulid(), t.id, u.id, t.date, now, now, now),
  ];
  if (opts.journal) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO journal_entries (id, user_id, plan_task_id, date, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(plan_task_id, date) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`,
      ).bind(ulid(), u.id, t.id, t.date, opts.journal, now, now),
    );
  }
  const res = await env.DB.batch(stmts);
  const completionId = (res[0]?.results?.[0] as { id: string } | undefined)?.id;
  if (!completionId) throw new ApiError("server_error", "Could not save the completion.");

  // XP once per completion (UNIQUE key); streak, quests and badges only on that first award.
  // 8.33: a user-made task pays only while the day has fewer than 5 paid ones; later ones
  // complete with 0 XP (the slot is taken per completion, so a repeat takes none).
  // R1-5: a library task pays once per day and task, whatever its id: a re-planned copy of a
  // task already paid today (a new id, a new completion) pays 0. The claim is a row of
  // xp_caps (kind "task_key", ref "<date>:<task_key>"), which outlives the task itself.
  const paid = t.custom === 1 ? await takeXpSlot(env, u.id, "task", t.date, completionId) : !t.task_key || (await claimTaskKey(env, u.id, t.date, t.task_key));
  const taskXp = paid ? await awardXp(env, u.id, "task", completionId, t.xp) : 0;
  let streakXp = 0;
  let quests: CompleteResult["quests_advanced"] = [];
  let badges: CompleteResult["badges_earned"] = [];
  let streak = await loadStreak(env, u.id);
  if (taskXp > 0) {
    const s = await markActiveDay(env, u.id, t.date);
    streakXp = s.xp;
    streak = s.streak;
    const week = mondayOf(t.date);
    await ensureQuests(env, u.id, week, u.goals);
    const drop = new Set(opts.dropMetrics ?? []);
    quests = await advanceQuests(env, u.id, week, metricsFor(t).filter((m) => !drop.has(m)));
    badges = await checkBadges(env, u.id);
  }
  const questXp = quests.reduce((s, q) => s + q.xp_awarded, 0);
  const badgeXp = badges.reduce((s, b) => s + b.xp_awarded, 0);
  const awarded = taskXp + streakXp + questXp + badgeXp;
  const after = before + awarded;
  return {
    task: taskOut({ ...t, status: "done", journal: opts.journal ?? t.journal }),
    xp_awarded: awarded,
    xp_breakdown: { task: taskXp, streak: streakXp, quests: questXp, badges: badgeXp },
    xp_total: after,
    rank: rankOut(after),
    streak: currentStreak(streak, today),
    quests_advanced: quests,
    badges_earned: badges,
    level_up: rankFor(after).level > rankFor(before).level,
  };
}
