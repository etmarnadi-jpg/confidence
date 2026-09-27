// Weekly quest pick. Pure module so the unit tests can load it.
import { daysBetween } from "./dates.ts";

export interface QuestLike {
  key: string;
  metric: string;
  goal: string;
  target: number;
}

/** Plan-task events can move these metrics in Phase 2 (workouts, focus and scans arrive later). */
export const TASK_METRICS = ["conversations", "evening_reviews", "tasks", "breathing"];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Three quests for the week: one per goal (in the user's order), topped up
 * with plan-task quests, three different metrics, varied by (seed = user + week).
 * Each quest's target is kept reachable: the smaller half of its metric's ladder.
 */
export function pickWeeklyQuests<Q extends QuestLike>(all: Q[], goals: string[], seed: string, n = 3): Q[] {
  const out: Q[] = [];
  const used = new Set<string>();
  const byMetric = new Map<string, Q[]>();
  for (const q of all) (byMetric.get(q.metric) ?? byMetric.set(q.metric, []).get(q.metric)!).push(q);
  const choose = (metric: string, salt: number) => {
    const ladder = [...(byMetric.get(metric) ?? [])].sort((a, b) => a.target - b.target);
    if (!ladder.length || used.has(metric)) return;
    const easy = ladder.slice(0, Math.max(1, Math.ceil(ladder.length / 2)));
    out.push(easy[hash(`${seed}:${metric}:${salt}`) % easy.length]!);
    used.add(metric);
  };
  const goalMetric: Record<string, string[]> = {
    social: ["conversations"],
    fitness: ["workouts"],
    mindset: ["evening_reviews", "breathing", "focus_sessions"],
    looks: ["scans"],
  };
  goals.forEach((g, i) => {
    if (out.length >= n) return;
    const options = goalMetric[g] ?? [];
    const task = options.filter((m) => TASK_METRICS.includes(m));
    const pool = task.length ? task : options;
    if (pool.length) choose(pool[hash(`${seed}:${g}`) % pool.length]!, i);
  });
  for (const m of ["tasks", "evening_reviews", "conversations", "breathing"]) {
    if (out.length >= n) break;
    choose(m, 9);
  }
  return out.slice(0, n);
}

/**
 * R2-3 (27 Sep 2026): the join week. Someone who joins on `firstDay` (their local date) after
 * the week's Monday has only the days left in the week (the join day counts), so each quest's
 * target is scaled to them: ceil(target x days left / 7), at least 1. Its XP stays. Any other
 * week (or no join day) keeps the whole target.
 */
export function joinWeekTarget(target: number, weekStart: string, firstDay: string | null): number {
  if (!firstDay || firstDay <= weekStart) return target;
  const left = 7 - daysBetween(weekStart, firstDay);
  if (left < 1 || left >= 7) return target;
  return Math.max(1, Math.ceil((target * left) / 7));
}
