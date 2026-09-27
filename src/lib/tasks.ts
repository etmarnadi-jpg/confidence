// Loading and completing one plan task (§4.6 POST /api/tasks/:id/complete).
// Shared by the tasks route and by breathing sessions (§4.10), which complete
// the plan task they were started from.
import type { Env } from "../env";
import { ApiError } from "./errors";
import { nowIso, ulid } from "./ids";
import { mondayOf } from "./dates";
import { isEveningReview } from "./plan-shape";
import { taskOut, type TaskRow, type UserCtx } from "./plans";
import { advanceQuests, awardXp, checkBadges, claimTaskKey, ensureQuests, loadStreak, markActiveDay, questRef, saveStreakStmt, takeXpSlot, xpTotal } from "./progress";
import { currentStreak, rankFor, type StreakState } from "./xp";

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
  const claim: [string, string] | null = t.custom === 1 ? ["task", completionId] : t.task_key ? ["task_key", `${t.date}:${t.task_key}`] : null;
  const paid = t.custom === 1 ? await takeXpSlot(env, u.id, "task", t.date, completionId) : !t.task_key || (await claimTaskKey(env, u.id, t.date, t.task_key));
  const taskXp = paid ? await awardXp(env, u.id, "task", completionId, t.xp) : 0;
  let streakXp = 0;
  let quests: CompleteResult["quests_advanced"] = [];
  let badges: CompleteResult["badges_earned"] = [];
  let streak = await loadStreak(env, u.id);
  if (taskXp > 0) {
    const before = streak;
    const s = await markActiveDay(env, u.id, t.date);
    streakXp = s.xp;
    streak = s.streak;
    const week = mondayOf(t.date);
    await ensureQuests(env, u.id, week, u.goals);
    const drop = new Set(opts.dropMetrics ?? []);
    const metrics = metricsFor(t).filter((m) => !drop.has(m));
    const moved: string[] = [];
    quests = await advanceQuests(env, u.id, week, metrics, moved);
    badges = await checkBadges(env, u.id);
    // R2-7: write down what this tick paid, so an untick takes exactly that back.
    const tick: TickBody = {
      xp: [["task", completionId], ...badges.filter((b) => b.xp_awarded > 0).map((b) => ["badge", b.key] as [string, string])],
      claim,
      quests: moved,
      week,
      metrics,
      badges: badges.map((b) => b.key),
    };
    const rows = [tickRow(env, u.id, completionId, t.date, tick)];
    if (s.streak.last_active_date !== before.last_active_date || streakXp > 0) rows.push(tickRow(env, u.id, `streak:${t.date}`, t.date, { before }));
    await env.DB.batch(rows);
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

// ------------------------------------------------------------------ R2-7: untick takes back what the tick paid

/** What one paid tick gave (tick_awards, migration 0013). Quest XP is found from the quests moved. */
type TickBody = { xp: [string, string][]; claim: [string, string] | null; quests: string[]; week: string; metrics: string[]; badges: string[] };

function tickRow(env: Env, userId: string, ref: string, date: string, body: unknown): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO tick_awards (user_id, ref, date, body, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, ref) DO UPDATE SET date = excluded.date, body = excluded.body, created_at = excluded.created_at`,
  ).bind(userId, ref, date, JSON.stringify(body), nowIso());
}

/**
 * R2-7 (27 Sep 2026): the task goes back to todo and the XP its tick paid goes with it:
 * the task's XP, the badges that tick earned (and their XP), one step off each quest it moved
 * (a quest that drops below its target is open again and its XP goes), one step off this
 * week's challenges on the same metrics, and the claim that stopped a second pay (so ticking
 * it again pays again, once). The streak step and its day XP go when the last done task of
 * that day is unticked (the streak is put back as it was before that day). A tick from before
 * this change (no tick_awards row) takes nothing back. Returns the XP taken back.
 */
export async function untickTask(env: Env, u: UserCtx, t: TaskRow): Promise<number> {
  const before = await xpTotal(env, u.id);
  const now = nowIso();
  const done = await env.DB.prepare("SELECT id FROM task_completions WHERE plan_task_id = ? AND date = ? AND user_id = ? AND status = 'done'")
    .bind(t.id, t.date, u.id)
    .first<{ id: string }>();
  await env.DB.prepare("UPDATE task_completions SET status = 'removed', updated_at = ? WHERE plan_task_id = ? AND date = ? AND user_id = ?")
    .bind(now, t.id, t.date, u.id)
    .run();
  if (!done) return 0;
  const row = await env.DB.prepare("SELECT body FROM tick_awards WHERE user_id = ? AND ref = ?").bind(u.id, done.id).first<{ body: string }>();
  const stmts: D1PreparedStatement[] = [];
  if (row) {
    const b = JSON.parse(row.body) as TickBody;
    for (const [kind, ref] of b.xp) stmts.push(env.DB.prepare("DELETE FROM xp_events WHERE user_id = ? AND kind = ? AND ref_id = ?").bind(u.id, kind, ref));
    if (b.claim) stmts.push(env.DB.prepare("DELETE FROM xp_caps WHERE user_id = ? AND kind = ? AND ref_id = ?").bind(u.id, b.claim[0], b.claim[1]));
    if (b.badges.length) stmts.push(env.DB.prepare("DELETE FROM user_badges WHERE user_id = ? AND badge_key IN (SELECT value FROM json_each(?))").bind(u.id, JSON.stringify(b.badges)));
    if (b.quests.length) {
      const qs = await env.DB.prepare(
        "SELECT id, custom_title, metric, progress, target, completed_at FROM quest_progress WHERE user_id = ? AND id IN (SELECT value FROM json_each(?))",
      )
        .bind(u.id, JSON.stringify(b.quests))
        .all<{ id: string; custom_title: string | null; metric: string; progress: number; target: number; completed_at: string | null }>();
      for (const q of qs.results) {
        const open = q.progress - 1 < q.target;
        if (open && q.completed_at) stmts.push(env.DB.prepare("DELETE FROM xp_events WHERE user_id = ? AND kind = 'quest' AND ref_id = ?").bind(u.id, questRef(q, b.week)));
        stmts.push(
          env.DB.prepare("UPDATE quest_progress SET progress = MAX(progress - 1, 0), completed_at = CASE WHEN ? THEN NULL ELSE completed_at END, updated_at = ? WHERE id = ?").bind(
            open ? 1 : 0,
            now,
            q.id,
          ),
        );
      }
    }
    if (b.metrics.length)
      stmts.push(
        env.DB.prepare(
          `UPDATE challenges SET creator_progress = MAX(creator_progress - (creator_id = ?1), 0),
                  opponent_progress = MAX(opponent_progress - (opponent_id = ?1), 0), updated_at = ?2
            WHERE (creator_id = ?1 OR opponent_id = ?1) AND status = 'active' AND week_start = ?3
              AND metric IN (SELECT value FROM json_each(?4))`,
        ).bind(u.id, now, b.week, JSON.stringify(b.metrics)),
      );
    stmts.push(env.DB.prepare("DELETE FROM tick_awards WHERE user_id = ? AND ref = ?").bind(u.id, done.id));
  }
  // The day's streak step goes with its last done task.
  const left = await env.DB.prepare("SELECT 1 AS x FROM task_completions WHERE user_id = ? AND date = ? AND status = 'done' LIMIT 1").bind(u.id, t.date).first();
  if (!left) {
    const st = await env.DB.prepare("SELECT body FROM tick_awards WHERE user_id = ? AND ref = ?").bind(u.id, `streak:${t.date}`).first<{ body: string }>();
    const cur = await loadStreak(env, u.id);
    if (st && cur.last_active_date === t.date) {
      const prev = (JSON.parse(st.body) as { before: StreakState }).before;
      stmts.push(saveStreakStmt(env, u.id, { ...prev, freeze_available_week: cur.freeze_available_week, freezes_used: cur.freezes_used }));
      stmts.push(env.DB.prepare("DELETE FROM xp_events WHERE user_id = ? AND kind = 'streak' AND ref_id = ?").bind(u.id, t.date));
      stmts.push(env.DB.prepare("DELETE FROM tick_awards WHERE user_id = ? AND ref = ?").bind(u.id, `streak:${t.date}`));
    }
  }
  if (stmts.length) await env.DB.batch(stmts);
  return before - (await xpTotal(env, u.id));
}
