// Calendar K: the day row's logic on Today, as pure functions (screens/Today.tsx draws it;
// web/test/calendar.test.ts drives it). Today is the live list; any other day is look only,
// from GET /api/plan/day (data/day.ts).
import type { DayCell } from "../components/DayRow.tsx";
import type { LookGroup } from "../components/day-table-model.ts";
import { addDays, dayAria, midDay, noPlanLine, shiftWeeks, weekBounds, weekOf, type DayCount } from "../lib/days.ts";
import type { PlanDay, PlanToday, Slot, Task } from "./types.ts";

export type Cal = { picked: string; weekStart: string };

/** On open: today, in this week. */
export function calStart(p: Pick<PlanToday, "date" | "week_start">): Cal {
  return { picked: p.date, weekStart: p.week_start };
}

/** Tapping a day of the week on show. */
export function calPick(c: Cal, date: string): Cal {
  return weekOf(c.weekStart).includes(date) ? { ...c, picked: date } : c;
}

/** Prev (-1) or Next (+1): a whole week, the same weekday picked; never past the range. */
export function calMove(c: Cal, n: number, today: string): Cal {
  const b = weekBounds(today);
  const ws = shiftWeeks(c.weekStart, n);
  if (ws < b.first || ws > b.last) return c;
  return { weekStart: ws, picked: shiftWeeks(c.picked, n) };
}

export function canMove(c: Cal, n: number, today: string): boolean {
  return calMove(c, n, today) !== c;
}

type WeekEntry = { date: string; tasks: number; done: number };

/**
 * The seven cells of the week on show. Counts: today from the live list; this week from
 * GET /api/plan/today; other weeks from a loaded day of that week (its answer has the week).
 */
export function rowCells(p: PlanToday, live: Task[], weekStart: string, loaded: Map<string, WeekEntry>): DayCell[] {
  const joined = p.joined_on ?? null;
  const countOf = (date: string): DayCount => {
    if (date === p.date) return { tasks: live.length, done: live.filter((t) => t.status === "done").length };
    const w = p.week.find((x) => x.date === date);
    if (w && typeof w.tasks === "number" && typeof w.done === "number") return { tasks: w.tasks, done: w.done };
    const l = loaded.get(date);
    return l ? { tasks: l.tasks, done: l.done } : null;
  };
  return weekOf(weekStart).map((date) => {
    const c = countOf(date);
    const before = joined !== null && date < joined;
    return {
      date,
      today: date === p.date,
      label: dayAria(date, p.date, c, before),
      count: c && c.tasks > 0 && date <= p.date && !before ? `${c.done}/${c.tasks}` : "",
    };
  });
}

/** The week entries of every loaded day, by date. */
export function loadedWeeks(days: Iterable<PlanDay>): Map<string, WeekEntry> {
  const m = new Map<string, WeekEntry>();
  for (const d of days) for (const w of d.week) m.set(w.date, w);
  return m;
}

const SLOTS: Array<[Slot, string]> = [
  ["morning", "Morning"],
  ["afternoon", "Afternoon"],
  ["evening", "Evening"],
];

export type OtherView = { kind: "empty"; date: string; head: string; line: string } | { kind: "table"; when: PlanDay["when"]; caption: string; groups: LookGroup[] };

/** What a day other than today shows: its tasks (look only), or why there are none. */
export function otherDayView(d: PlanDay): OtherView {
  const all = SLOTS.flatMap(([s]) => d.slots[s] ?? []);
  // A day before the account was made says so, even when the week's plan (made for the whole
  // week on the first day) put tasks on it: nothing was missed before joining.
  if (d.before_joined) return { kind: "empty", date: d.date, head: "Before you joined", line: d.joined_on ? `Your first day was ${midDay(d.joined_on)}.` : "Your record starts on the day you joined." };
  if (!all.length) {
    const [head, line] =
      d.when === "future"
        ? d.plan
          ? ["Nothing planned", "No tasks are planned for this day."]
          : ["No plan yet", noPlanLine(d.date, d.today)]
        : d.plan
          ? ["No tasks", "Nothing was planned for this day."]
          : ["No plan", "There was no plan that week."];
    return { kind: "empty", date: d.date, head, line };
  }
  return {
    kind: "table",
    when: d.when,
    caption: `Tasks for ${midDay(d.date)}`,
    groups: SLOTS.map(([s, label]) => ({
      label,
      tasks: (d.slots[s] ?? []).map((t) => ({ key: t.id, title: t.title, minutes: t.minutes, xp: t.xp, xp_earned: t.xp_earned, status: t.status })),
    })),
  };
}

// ------------------------------------------------------------------ final fixes part 1 (27 Sep 2026)

/**
 * R2-1: a day left before its answer came (its request aborted) is forgotten, so picking it
 * again asks for it again. Only a day still "loading" goes; a loaded or failed day stays.
 * Returns the same map when nothing changes.
 */
export function forgetLoading<T extends { status: string }>(days: Map<string, T>, date: string): Map<string, T> {
  if (days.get(date)?.status !== "loading") return days;
  const n = new Map(days);
  n.delete(date);
  return n;
}

/** R2-2: milliseconds from `now` to the next midnight of the device's day, plus a small margin. */
export function msToMidnight(now: Date, margin = 2000): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next.getTime() - now.getTime() + margin;
}

/** R2-3: the join week's quests are sized to its days left (the server does it; this says so). */
export function joinWeekLine(joinedOn: string | null | undefined, weekStart: string): boolean {
  return !!joinedOn && joinedOn > weekStart && joinedOn <= addDays(weekStart, 6);
}

