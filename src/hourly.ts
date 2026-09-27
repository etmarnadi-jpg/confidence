// Hourly cron (§1 "0 * * * *", §4.14): clean-up (expired sessions, old usage
// counters = the daily counter rollover, stale rate-limit / in-flight / cache
// rows), challenge settling (§4.12), the §6.2 streak day at local midnight,
// the weekly plan work for anyone the Monday run did not reach, then the
// scheduled notifications (morning, evening, streak_risk, plan_ready).
//
// FREE PLAN: one invocation may make 50 D1 queries / 50 subrequests. Every step
// works on whole sets in one statement where it can, and caps its batch:
// at most SEND_CAP sends, SETTLE_CAP challenges and 1 weekly plan per run.
import type { Env } from "./env";
import { runWeekly, type WeeklyResult } from "./cron";
import { nowIso, ulid } from "./lib/ids";
import { addDays, localDate, mondayOf } from "./lib/dates";
import { XP, recordActiveDay } from "./lib/xp";
import { loadStreak, saveStreak } from "./lib/progress";
import {
  atLocalMidnight,
  challengeWinner,
  dueThisHour,
  eveningText,
  lastFinishedWeekStart,
  morningText,
  streakRiskText,
  type NotifyUser,
} from "./lib/schedule";
import { deliver, loadSubs, recordOutcome, type NotifyKind } from "./lib/notify";

export const SEND_CAP = 20;
export const SETTLE_CAP = 25;
export const USAGE_KEEP_DAYS = 35;

export interface HourlyResult {
  at: string;
  cleanup: Record<string, number> | { error: string };
  challenges: { settled: number; expired: number; winners: { challenge_id: string; winner_id: string | null; xp: number }[] } | { error: string };
  streak: { paid: { user_id: string; date: string }[] } | { error: string };
  weekly: WeeklyResult | { skipped: string } | { error: string };
  notifications: { due: number; sent: { user_id: string; kind: NotifyKind; channel: string | null; ok: boolean; error: string | null }[]; capped: boolean } | { error: string };
}

const errOf = (err: unknown) => ({ error: String(err instanceof Error ? err.message : err).slice(0, 300) });

async function cleanup(env: Env, now: Date): Promise<Record<string, number>> {
  const iso = now.toISOString();
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const keepFrom = addDays(iso.slice(0, 10), -USAGE_KEEP_DAYS);
  const steps: [string, D1PreparedStatement][] = [
    ["sessions_expired", env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(iso)],
    ["sign_in_codes_old", env.DB.prepare("DELETE FROM sign_in_codes WHERE expires_at <= ?").bind(ago(86_400_000))],
    // The magic link was retired in Part A (26 Sep 2026); this clears its last rows.
    ["magic_links_old", env.DB.prepare("DELETE FROM magic_links WHERE expires_at <= ?").bind(ago(86_400_000))],
    ["usage_counters_old", env.DB.prepare("DELETE FROM usage_counters WHERE date < ?").bind(keepFrom)],
    // 20 minutes: the per-email sign-in windows (BH-12, R1-10) are 15 minutes long. The day
    // counters (keys "day:...", R1-2 and R1-11) are kept 2 days.
    ["rate_limits_old", env.DB.prepare("DELETE FROM rate_limits WHERE (key NOT LIKE 'day:%' AND window_start < ?) OR window_start < ?").bind(ago(1_200_000), ago(2 * 86_400_000))],
    ["inflight_expired", env.DB.prepare("DELETE FROM inflight WHERE expires_at <= ?").bind(iso)],
    ["moderation_cache_expired", env.DB.prepare("DELETE FROM moderation_cache WHERE expires_at <= ?").bind(iso)],
    ["notifications_old", env.DB.prepare("DELETE FROM notifications WHERE created_at < ?").bind(ago(90 * 86_400_000))],
  ];
  const res = await env.DB.batch(steps.map((s) => s[1]));
  return Object.fromEntries(steps.map((s, i) => [s[0], res[i]?.meta.changes ?? 0]));
}

async function settleChallenges(env: Env, now: Date) {
  const cutoff = lastFinishedWeekStart(now);
  const r = await env.DB.prepare(
    `SELECT id, creator_id, opponent_id, status, creator_progress, opponent_progress FROM challenges
      WHERE status IN ('pending', 'active') AND week_start <= ? ORDER BY week_start LIMIT ?`,
  )
    .bind(cutoff, SETTLE_CAP)
    .all<{ id: string; creator_id: string; opponent_id: string; status: string; creator_progress: number; opponent_progress: number }>();
  const iso = now.toISOString();
  const stmts: D1PreparedStatement[] = [];
  const winners: { challenge_id: string; winner_id: string | null; xp: number }[] = [];
  let expired = 0;
  for (const ch of r.results) {
    if (ch.status === "pending") {
      // Never accepted before the week ended.
      stmts.push(env.DB.prepare("UPDATE challenges SET status = 'declined', settled_at = ?, updated_at = ? WHERE id = ? AND status = 'pending'").bind(iso, iso, ch.id));
      expired++;
      continue;
    }
    const winner = challengeWinner(ch.creator_id, ch.opponent_id, ch.creator_progress, ch.opponent_progress);
    const xp = winner ? XP.challenge : 0;
    stmts.push(
      env.DB.prepare("UPDATE challenges SET status = 'done', winner_id = ?, xp_awarded = ?, settled_at = ?, updated_at = ? WHERE id = ? AND status = 'active'").bind(
        winner,
        xp,
        iso,
        iso,
        ch.id,
      ),
    );
    if (winner) {
      // UNIQUE (user, kind, ref) = paid once, even if this run is repeated.
      stmts.push(
        env.DB.prepare(
          `INSERT INTO xp_events (id, user_id, amount, kind, ref_id, created_at, updated_at) VALUES (?, ?, ?, 'challenge', ?, ?, ?)
           ON CONFLICT(user_id, kind, ref_id) DO NOTHING`,
        ).bind(ulid(), winner, xp, ch.id, iso, iso),
      );
    }
    winners.push({ challenge_id: ch.id, winner_id: winner, xp });
  }
  if (stmts.length) await env.DB.batch(stmts);
  return { settled: winners.length, expired, winners };
}

/**
 * §6.2 streak day (20 XP) "awarded by the hourly cron at local midnight for
 * yesterday". Since Phase 2 it is paid the moment the day's first task is done
 * (ref = the date); at local midnight this pays any active yesterday that was
 * not paid (the same unique key, so never twice) and moves the streak.
 */
async function streakMidnight(env: Env, users: NotifyUser[], now: Date) {
  const due = atLocalMidnight(users, now);
  if (!due.length) return { paid: [] };
  const iso = now.toISOString();
  const r = await env.DB.prepare(
    `INSERT INTO xp_events (id, user_id, amount, kind, ref_id, created_at, updated_at)
     SELECT json_extract(j.value, '$.id'), json_extract(j.value, '$.u'), ?1, 'streak', json_extract(j.value, '$.d'), ?2, ?2
       FROM json_each(?3) j
      WHERE EXISTS (SELECT 1 FROM task_completions tc WHERE tc.user_id = json_extract(j.value, '$.u')
                      AND tc.date = json_extract(j.value, '$.d') AND tc.status = 'done')
     ON CONFLICT(user_id, kind, ref_id) DO NOTHING
     RETURNING user_id, ref_id`,
  )
    .bind(XP.streak, iso, JSON.stringify(due.map((d) => ({ id: ulid(), u: d.user_id, d: d.yesterday }))))
    .all<{ user_id: string; ref_id: string }>();
  const paid: { user_id: string; date: string }[] = [];
  for (const row of r.results.slice(0, 5)) {
    const s = await loadStreak(env, row.user_id);
    const next = recordActiveDay(s, row.ref_id);
    if (next.changed) await saveStreak(env, row.user_id, next.state);
    paid.push({ user_id: row.user_id, date: row.ref_id });
  }
  return { paid };
}

interface Planned {
  user_id: string;
  email: string;
  kind: NotifyKind;
  scheduled_for: string;
  title: string;
  body: string;
  path: string;
}

async function scheduledNotifications(env: Env, users: (NotifyUser & { email: string; notify_streak_risk?: number | null })[], now: Date) {
  const due = dueThisHour(users, now);
  const byId = new Map(users.map((u) => [u.id, u]));
  const planned: Planned[] = [];

  if (due.length) {
    // Today's tasks and the streak for every due user, in one query.
    const r = await env.DB.prepare(
      `SELECT json_extract(j.value, '$.u') AS user_id,
              (SELECT COUNT(*) FROM plan_tasks pt WHERE pt.user_id = json_extract(j.value, '$.u') AND pt.date = json_extract(j.value, '$.d')) AS total,
              (SELECT COUNT(*) FROM task_completions tc WHERE tc.user_id = json_extract(j.value, '$.u') AND tc.date = json_extract(j.value, '$.d') AND tc.status = 'done') AS done,
              (SELECT current FROM streaks s WHERE s.user_id = json_extract(j.value, '$.u')) AS streak,
              (SELECT last_active_date FROM streaks s WHERE s.user_id = json_extract(j.value, '$.u')) AS last_active
         FROM json_each(?) j`,
    )
      .bind(JSON.stringify(due.map((d) => ({ u: d.user_id, d: d.date }))))
      .all<{ user_id: string; total: number; done: number; streak: number | null; last_active: string | null }>();
    const stats = new Map(r.results.map((x) => [x.user_id, x]));
    for (const d of due) {
      const s = stats.get(d.user_id);
      const u = byId.get(d.user_id)!;
      const total = s?.total ?? 0;
      const done = s?.done ?? 0;
      const key = `${d.date}T${String(d.hour).padStart(2, "0")}`;
      // Streak at risk: nothing done today and the streak is alive through yesterday.
      // R9: skipped when the user turned the streak-at-risk switch off.
      const risk = d.kinds.includes("streak_risk") && u.notify_streak_risk !== 0 && done === 0 && (s?.streak ?? 0) > 0 && s?.last_active === addDays(d.date, -1);
      if (risk) planned.push({ user_id: d.user_id, email: u.email, kind: "streak_risk", scheduled_for: key, title: "Streak at risk", body: streakRiskText(s!.streak!), path: "/app" });
      if (d.kinds.includes("morning")) planned.push({ user_id: d.user_id, email: u.email, kind: "morning", scheduled_for: key, title: "Good morning", body: morningText(total), path: "/app" });
      // One evening message: the streak warning replaces the review in the same hour.
      if (d.kinds.includes("evening") && !risk) planned.push({ user_id: d.user_id, email: u.email, kind: "evening", scheduled_for: key, title: "Evening review", body: eveningText(Math.max(0, total - done), total), path: "/app" });
    }
  }

  // plan_ready: a model (or fallback) plan for this week and no plan_ready sent for it yet.
  const week = mondayOf(localDate("UTC", now));
  const pr = await env.DB.prepare(
    `SELECT p.user_id, p.week_start, u.email FROM plans p
       JOIN users u ON u.id = p.user_id AND u.deleted_at IS NULL AND u.age_confirmed_at IS NOT NULL
       LEFT JOIN profiles pf ON pf.user_id = p.user_id
       LEFT JOIN notifications n ON n.user_id = p.user_id AND n.kind = 'plan_ready' AND n.scheduled_for = p.week_start
      WHERE p.week_start = ? AND p.source IN ('model', 'fallback') AND COALESCE(pf.muted, 0) = 0
        AND COALESCE(pf.notify_plan_ready, 1) = 1 AND n.id IS NULL
      LIMIT ?`,
  )
    .bind(week, SEND_CAP)
    .all<{ user_id: string; week_start: string; email: string }>();
  for (const p of pr.results) {
    planned.push({ user_id: p.user_id, email: p.email, kind: "plan_ready", scheduled_for: p.week_start, title: "Your week is planned", body: "Your plan for this week is ready.", path: "/app" });
  }

  const capped = planned.length > SEND_CAP;
  const batch = planned.slice(0, SEND_CAP);
  if (!batch.length) return { due: due.length, sent: [], capped };

  // Claim first: the UNIQUE (user, kind, scheduled_for) key means a repeated run sends nothing twice.
  const iso = now.toISOString();
  const claim = await env.DB.prepare(
    `INSERT INTO notifications (id, user_id, kind, scheduled_for, sent_at, channel, error, body, provider_id, created_at, updated_at)
     SELECT json_extract(j.value, '$.id'), json_extract(j.value, '$.u'), json_extract(j.value, '$.k'), json_extract(j.value, '$.s'),
            NULL, NULL, NULL, json_extract(j.value, '$.b'), NULL, ?1, ?1
       FROM json_each(?2) j WHERE true
     ON CONFLICT(user_id, kind, scheduled_for) DO NOTHING
     RETURNING id, user_id, kind, scheduled_for`,
  )
    .bind(iso, JSON.stringify(batch.map((p) => ({ id: ulid(), u: p.user_id, k: p.kind, s: p.scheduled_for, b: p.body }))))
    .all<{ id: string; user_id: string; kind: string; scheduled_for: string }>();
  const claimed = claim.results;
  const subs = await loadSubs(env, [...new Set(claimed.map((x) => x.user_id))]);
  const outcomes: D1PreparedStatement[] = [];
  const sent: { user_id: string; kind: NotifyKind; channel: string | null; ok: boolean; error: string | null }[] = [];
  for (const row of claimed) {
    const p = batch.find((x) => x.user_id === row.user_id && x.kind === row.kind && x.scheduled_for === row.scheduled_for);
    if (!p) continue;
    const r = await deliver(env, { user_id: p.user_id, email: p.email, subs: subs.get(p.user_id) ?? [] }, { kind: p.kind, title: p.title, body: p.body, path: p.path });
    // A push that failed may have changed failed_count: reload for the next message to the same user.
    if (r.push.some((x) => !x.ok)) subs.set(p.user_id, (await loadSubs(env, [p.user_id])).get(p.user_id) ?? []);
    outcomes.push(recordOutcome(env, row.id, r));
    sent.push({ user_id: p.user_id, kind: p.kind, channel: r.channel, ok: r.ok, error: r.error });
  }
  if (outcomes.length) await env.DB.batch(outcomes);
  return { due: due.length, sent, capped };
}

export async function runHourly(env: Env, opts: { weekly?: boolean; now?: Date } = {}): Promise<HourlyResult> {
  const now = opts.now ?? new Date();
  const out: HourlyResult = {
    at: nowIso(),
    cleanup: { error: "not run" },
    challenges: { error: "not run" },
    streak: { error: "not run" },
    weekly: { skipped: "not run" },
    notifications: { error: "not run" },
  };
  out.cleanup = await cleanup(env, now).catch(errOf);
  out.challenges = await settleChallenges(env, now).catch(errOf);

  let users: (NotifyUser & { email: string; notify_streak_risk?: number | null })[] = [];
  try {
    const r = await env.DB.prepare(
      `SELECT u.id, u.email, u.timezone, p.notify_morning, p.notify_evening, p.muted, p.notify_streak_risk
         FROM users u JOIN profiles p ON p.user_id = u.id
        WHERE u.deleted_at IS NULL AND u.age_confirmed_at IS NOT NULL LIMIT 5000`,
    ).all<NotifyUser & { email: string; notify_streak_risk: number | null }>();
    users = r.results;
  } catch (err) {
    out.streak = errOf(err);
    out.notifications = errOf(err);
    return out;
  }
  out.streak = await streakMidnight(env, users, now).catch(errOf);

  // Monday 12:00 UTC belongs to the weekly trigger; every other hour picks up one user it missed.
  const mondayNoon = now.getUTCDay() === 1 && now.getUTCHours() === 12;
  if (opts.weekly === false) out.weekly = { skipped: "asked" };
  else if (mondayNoon) out.weekly = { skipped: "weekly trigger runs this hour" };
  else out.weekly = await runWeekly(env, { batch: 1, now }).catch(errOf);

  out.notifications = await scheduledNotifications(env, users, now).catch(errOf);
  console.log(JSON.stringify({ cron: "hourly", at: out.at, notifications: "sent" in out.notifications ? out.notifications.sent.length : "error" }));
  return out;
}
