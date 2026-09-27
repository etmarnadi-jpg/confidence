// Calendar K (CALENDAR-SPEC-2026-09-26): the day row on Today. Pure helpers for
// GET /api/plan/day (src/routes/plans.ts), kept free of D1 so the unit tests load them.
// Dates are "YYYY-MM-DD" in the user's time zone (§2).
import { addDays, localDate, mondayOf } from "./dates";

/** How far the day row may look: this week, 52 whole weeks back and 4 whole weeks ahead. */
export const DAY_RANGE = { weeksBack: 52, weeksAhead: 4 } as const;

/** The first and last date GET /api/plan/day answers for, seen from `today`. */
export function dayRange(today: string): { from: string; to: string } {
  const monday = mondayOf(today);
  return { from: addDays(monday, -7 * DAY_RANGE.weeksBack), to: addDays(monday, 7 * DAY_RANGE.weeksAhead + 6) };
}

export type When = "past" | "today" | "future";

export function whenOf(date: string, today: string): When {
  return date < today ? "past" : date > today ? "future" : "today";
}

/** The day the account was made, in the user's time zone (null when unknown). */
export function joinedOn(createdAt: string | null, tz: string): string | null {
  if (!createdAt) return null;
  const t = Date.parse(createdAt);
  return Number.isNaN(t) ? null : localDate(tz, new Date(t));
}

/**
 * A task's status as the day row shows it: a past day is the record (done, skipped or
 * missed); today is live (done, skipped, todo); a future day is only planned.
 */
export type DayStatus = "done" | "skipped" | "missed" | "todo" | "planned";

export function dayStatus(stored: string | null, when: When): DayStatus {
  if (when === "future") return "planned";
  if (stored === "done") return "done";
  if (stored === "skipped") return "skipped";
  return when === "past" ? "missed" : "todo";
}

export interface DayTask {
  status: DayStatus;
  xp: number;
  xp_earned: number;
}

export interface DaySummary {
  tasks: number;
  done: number;
  skipped: number;
  missed: number;
  xp_planned: number;
  xp_earned: number;
  /** Tasks done over tasks, as donePct (the Today strip's %). */
  done_pct: number;
}

export function summarize(tasks: DayTask[]): DaySummary {
  const done = tasks.filter((t) => t.status === "done");
  return {
    tasks: tasks.length,
    done: done.length,
    skipped: tasks.filter((t) => t.status === "skipped").length,
    missed: tasks.filter((t) => t.status === "missed").length,
    xp_planned: tasks.reduce((s, t) => s + t.xp, 0),
    xp_earned: done.reduce((s, t) => s + t.xp_earned, 0),
    done_pct: tasks.length ? Math.round((done.length / tasks.length) * 100) : 0,
  };
}

/**
 * The XP a task actually paid: its `task` XP event, for a task that is done. A user-made
 * task past the day's five paid ones (8.33) is done with 0. A task that was done and then
 * unticked keeps its event (XP is never removed) but shows 0 here, as it is not done.
 */
export function earned(status: DayStatus, eventAmount: number | null): number {
  return status === "done" ? Math.max(0, eventAmount ?? 0) : 0;
}
