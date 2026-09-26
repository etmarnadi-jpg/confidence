// §6.2 XP and ranks, §6.3 streaks. Pure module (only imports dates.ts) so the
// unit tests can load it.
import { addDays, isoWeek } from "./dates.ts";

export const XP = {
  workout: 40,
  focus: 30,
  focus_break: 10,
  scan: 15,
  quest: 150,
  streak: 20,
  challenge: 100,
  badge: 50,
} as const;

export const TASK_XP_MIN = 10;
export const TASK_XP_MAX = 50;

export interface Rank {
  level: number;
  name: string;
  min_xp: number;
  motto: string;
}

export const RANKS: Rank[] = [
  { level: 1, name: "Rookie", min_xp: 0, motto: "First steps" },
  { level: 2, name: "Bronze", min_xp: 500, motto: "Showing up" },
  { level: 3, name: "Silver", min_xp: 1500, motto: "Habits daily" },
  { level: 4, name: "Gold", min_xp: 3000, motto: "Weeks of work" },
  { level: 5, name: "Pro", min_xp: 5000, motto: "Discipline over mood" },
  { level: 6, name: "Elite", min_xp: 8000, motto: "Seven weeks strong" },
  { level: 7, name: "Prime", min_xp: 12000, motto: "Built, not born" },
  { level: 8, name: "Titan", min_xp: 15000, motto: "About three months" },
  { level: 9, name: "Legendary", min_xp: 25000, motto: "Five months unbroken" },
  { level: 10, name: "Mythic", min_xp: 52000, motto: "Eleven months unbroken" },
];

export interface RankInfo {
  total: number;
  level: number;
  rank_name: string;
  motto: string;
  next_rank: string | null;
  next_rank_xp: number | null;
  xp_to_next: number;
  pct: number;
}

export function rankFor(total: number): RankInfo {
  const t = Math.max(0, Math.floor(total));
  let i = 0;
  while (i + 1 < RANKS.length && t >= RANKS[i + 1]!.min_xp) i++;
  const cur = RANKS[i]!;
  const next = RANKS[i + 1] ?? null;
  const pct = next ? Math.floor(((t - cur.min_xp) / (next.min_xp - cur.min_xp)) * 100) : 100;
  return {
    total: t,
    level: cur.level,
    rank_name: cur.name,
    motto: cur.motto,
    next_rank: next?.name ?? null,
    next_rank_xp: next?.min_xp ?? null,
    xp_to_next: next ? next.min_xp - t : 0,
    pct,
  };
}

// ------------------------------------------------------------------ streaks

export interface StreakState {
  current: number;
  longest: number;
  last_active_date: string | null;
  /** ISO week in which the freeze was last used ("2026-W39"), or null. */
  freeze_available_week: string | null;
  freezes_used: number;
}

export const EMPTY_STREAK: StreakState = {
  current: 0,
  longest: 0,
  last_active_date: null,
  freeze_available_week: null,
  freezes_used: 0,
};

/** A day with ≥ 1 task done. Returns the new state and whether it moved. */
export function recordActiveDay(s: StreakState, day: string): { state: StreakState; changed: boolean } {
  if (s.last_active_date && day <= s.last_active_date) return { state: s, changed: false };
  const continues = s.last_active_date === addDays(day, -1);
  const current = continues ? s.current + 1 : 1;
  return {
    state: { ...s, current, longest: Math.max(s.longest, current), last_active_date: day },
    changed: true,
  };
}

/**
 * BH-13: a task done on an EARLIER day than the last active one (ticked late, up to
 * 7 days back) rebuilds the streak from the days that count: every day with a task
 * done, and every day a freeze covered. `current` is the run of such days ending at
 * the last active day; `longest` the longest run. Neither goes down (a task deleted
 * later takes its day out of the list, not out of the streak already earned).
 */
export function rebuildStreak(s: StreakState, days: Iterable<string>): StreakState {
  const set = new Set(days);
  const last = [s.last_active_date, ...set].filter((d): d is string => !!d).sort().pop() ?? null;
  if (!last) return s;
  set.add(last);
  let current = 0;
  for (let d = last; set.has(d); d = addDays(d, -1)) current++;
  let longest = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of [...set].sort()) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  const cur = Math.max(current, last === s.last_active_date ? s.current : 0);
  return { ...s, current: cur, longest: Math.max(s.longest, longest, cur), last_active_date: last };
}

/** What the streak shows today: a gap of more than one day means it is broken (0). */
export function currentStreak(s: StreakState, today: string): number {
  if (!s.last_active_date) return 0;
  return s.last_active_date >= addDays(today, -1) ? s.current : 0;
}

export function freezeAvailable(s: StreakState, today: string): boolean {
  return s.freeze_available_week !== isoWeek(today);
}

/**
 * §4.7 POST /api/streak/freeze: use this week's freeze to cover yesterday.
 * Only when yesterday was missed and the day before was active (the streak is
 * alive through that day). Otherwise a reason code for the 409.
 */
export function applyFreeze(
  s: StreakState,
  today: string,
): { ok: true; state: StreakState } | { ok: false; reason: "no_freeze_left" | "nothing_to_freeze" } {
  if (!freezeAvailable(s, today)) return { ok: false, reason: "no_freeze_left" };
  const yesterday = addDays(today, -1);
  if (!s.last_active_date || s.current < 1 || s.last_active_date !== addDays(today, -2)) {
    return { ok: false, reason: "nothing_to_freeze" };
  }
  return {
    ok: true,
    state: {
      ...s,
      last_active_date: yesterday,
      freeze_available_week: isoWeek(today),
      freezes_used: s.freezes_used + 1,
    },
  };
}
