// §5.2 plan rules, applied in code to whatever the model returned (or to the
// fallback). Pure module (only imports dates.ts) so the unit tests can load it.
import { addDays, daysBetween, isoWeekday } from "./dates.ts";

export const SLOTS = ["morning", "afternoon", "evening"] as const;
export type Slot = (typeof SLOTS)[number];
export const KINDS = ["do", "journal", "breathing", "social", "workout"] as const;
export type Kind = (typeof KINDS)[number];
export const EVENING_REVIEW = "evening_review";
export const MIN_TASKS = 3;
export const MAX_TASKS = 6;
export const MAX_NEW_TITLES = 2;

export interface LibraryTask {
  key: string;
  title: string;
  one_line: string;
  why: string;
  minutes: number;
  slot: Slot;
  xp: number;
  icon: string;
  goal: string;
  kind: Kind;
}

export interface Program {
  slug: string;
  name: string;
  days: number;
  goal: string;
  description: string;
  phases: { from_day: number; to_day: number; week: string[][] }[];
}

/** One plan_tasks row before ids. */
export interface PlanRow {
  date: string;
  slot: Slot;
  position: number;
  title: string;
  one_line: string;
  why: string;
  minutes: number;
  xp: number;
  icon: string;
  kind: Kind;
  goal: string | null;
  task_key: string | null;
}

/** The model's item: a library key, or a new task written out in full. */
export type ModelItem =
  | { task_key: string }
  | { title: string; one_line: string; why: string; minutes: number; xp: number; icon: string; kind: Kind };

export interface ModelPlan {
  focus_label: string;
  focus_pct: number;
  days: { date: string; slots: Record<Slot, ModelItem[]> }[];
}

export const FOCUS_LABELS: Record<string, string> = {
  social: "Social Confidence",
  fitness: "Fitness Confidence",
  mindset: "Mindset & Focus",
  looks: "Style & Presence",
};

const clampInt = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(n) ? n : lo)));
const text = (s: unknown, max: number) => (typeof s === "string" ? s.trim().replace(/\s+/g, " ").slice(0, max) : "");

/** Task keys for program day `day` (1-based), or [] outside the program. */
export function programDayKeys(p: Program, day: number): string[] {
  if (day < 1 || day > p.days) return [];
  const phase = p.phases.find((ph) => day >= ph.from_day && day <= ph.to_day);
  if (!phase) return [];
  return [...(phase.week[(day - 1) % phase.week.length] ?? [])];
}

/** Program day number for `date` when the program started on `startedOn` (day 1). */
export function programDayOn(startedOn: string, date: string): number {
  return daysBetween(startedOn, date) + 1;
}

function fromLibrary(t: LibraryTask, date: string): PlanRow {
  return {
    date,
    slot: t.slot,
    position: 0,
    title: t.title,
    one_line: t.one_line,
    why: t.why,
    minutes: t.minutes,
    xp: t.xp,
    icon: t.icon,
    kind: t.kind,
    goal: t.goal,
    task_key: t.key,
  };
}

export function isEveningReview(r: { task_key: string | null; title: string }): boolean {
  return r.task_key === EVENING_REVIEW || /evening review/i.test(r.title);
}

/**
 * The same rules for every day, whoever wrote it: no duplicates, at most two
 * new titles, exactly one evening review (in the evening), 3–6 tasks, and
 * within minutes_per_day where possible (the review is always kept).
 * `pad` supplies library tasks to top a short day up to three.
 */
export function repairDay(
  rows: PlanRow[],
  date: string,
  lib: Map<string, LibraryTask>,
  minutesPerDay: number,
  pad: string[],
  fixedMinutes = 0,
): { rows: PlanRow[]; repairs: string[] } {
  const repairs: string[] = [];
  const seen = new Set<string>();
  let newTitles = 0;
  let out: PlanRow[] = [];
  for (const r of rows) {
    const id = r.task_key ?? `title:${r.title.toLowerCase()}`;
    if (seen.has(id)) {
      repairs.push(`${date}: dropped duplicate ${id}`);
      continue;
    }
    if (isEveningReview(r)) {
      seen.add(id);
      continue; // re-added once below, in the evening
    }
    if (!r.task_key) {
      if (newTitles >= MAX_NEW_TITLES) {
        repairs.push(`${date}: dropped extra new title "${r.title}"`);
        continue;
      }
      newTitles++;
    }
    seen.add(id);
    out.push(r);
  }
  const review = lib.get(EVENING_REVIEW);
  const reviewRow: PlanRow = review
    ? fromLibrary(review, date)
    : { date, slot: "evening", position: 0, title: "Evening Review", one_line: "What went well, what did not, tomorrow's one thing", why: "Closing the day on purpose makes tomorrow start clear.", minutes: 5, xp: 20, icon: "moon", kind: "journal", goal: "mindset", task_key: EVENING_REVIEW };
  if (!rows.some(isEveningReview)) repairs.push(`${date}: added the evening review`);

  // Time budget: drop the longest tasks while over budget and above the minimum.
  const budget = Math.max(10, minutesPerDay - fixedMinutes);
  const total = () => out.reduce((s, r) => s + r.minutes, 0) + reviewRow.minutes;
  while (out.length + 1 > MIN_TASKS && total() > Math.ceil(budget * 1.25)) {
    let longest = 0;
    for (let i = 1; i < out.length; i++) if (out[i]!.minutes > out[longest]!.minutes) longest = i;
    repairs.push(`${date}: dropped "${out[longest]!.title}" (over ${minutesPerDay} min)`);
    out.splice(longest, 1);
  }
  if (out.length + 1 > MAX_TASKS) {
    repairs.push(`${date}: trimmed to ${MAX_TASKS} tasks`);
    out = out.slice(0, MAX_TASKS - 1);
  }
  for (const k of pad) {
    if (out.length + 1 >= MIN_TASKS) break;
    const t = lib.get(k);
    if (!t || seen.has(k) || k === EVENING_REVIEW) continue;
    seen.add(k);
    out.push(fromLibrary(t, date));
    repairs.push(`${date}: padded with ${k}`);
  }
  out.push(reviewRow);
  return { rows: positionRows(out), repairs };
}

/** Sort by slot (morning → evening), keep order inside a slot, number positions 0..n per slot. */
export function positionRows(rows: PlanRow[]): PlanRow[] {
  const bySlot = new Map<Slot, PlanRow[]>(SLOTS.map((s) => [s, []]));
  for (const r of rows) bySlot.get(r.slot)!.push(r);
  const out: PlanRow[] = [];
  for (const s of SLOTS) bySlot.get(s)!.forEach((r, i) => out.push({ ...r, position: i }));
  return out;
}

/** Library keys for padding a day: the program's keys, then the user's goals round-robin. */
export function padKeys(lib: LibraryTask[], goals: string[], dayIndex: number): string[] {
  const g = goals.length ? goals : ["mindset", "social", "fitness"];
  const perGoal = g.map((goal) => lib.filter((t) => t.goal === goal && t.key !== EVENING_REVIEW));
  const out: string[] = [];
  for (let i = 0; i < 6; i++) {
    const list = perGoal[i % perGoal.length]!;
    if (list.length) out.push(list[(dayIndex * 3 + i) % list.length]!.key);
  }
  return out;
}

export interface FallbackInput {
  dates: string[];
  library: LibraryTask[];
  goals: string[];
  minutesPerDay: number;
  program: Program | null;
  programStartedOn: string | null;
  /** Minutes already taken by recurring custom tasks, per date. */
  fixedMinutes?: Record<string, number>;
}

/** §5.2 fallback: program_days for this week (or the library by goals) + the rules. */
export function fallbackPlan(input: FallbackInput): { rows: PlanRow[]; focus_label: string; focus_pct: number } {
  const lib = new Map(input.library.map((t) => [t.key, t]));
  const rows: PlanRow[] = [];
  input.dates.forEach((date, i) => {
    const dayIndex = input.programStartedOn ? programDayOn(input.programStartedOn, date) : i + 1;
    let keys = input.program && input.programStartedOn ? programDayKeys(input.program, dayIndex) : [];
    const pad = padKeys(input.library, input.goals, Math.max(0, dayIndex) + isoWeekday(date));
    if (!keys.length) keys = pad.slice(0, 3);
    const day = keys.map((k) => lib.get(k)).filter((t): t is LibraryTask => !!t).map((t) => fromLibrary(t, date));
    rows.push(...repairDay(day, date, lib, input.minutesPerDay, pad, input.fixedMinutes?.[date] ?? 0).rows);
  });
  const focusGoal = input.program?.goal ?? input.goals[0] ?? "mindset";
  return { rows, focus_label: FOCUS_LABELS[focusGoal] ?? "Confidence", focus_pct: focusShare(rows, focusGoal) };
}

/** Share of the week's tasks in the focus goal, 0–100. */
export function focusShare(rows: PlanRow[], goal: string): number {
  if (!rows.length) return 0;
  return Math.round((rows.filter((r) => r.goal === goal).length / rows.length) * 100);
}

/**
 * The model's plan → rows. Dates are taken from `dates` by position (the
 * model's own date strings are ignored), then every day goes through repairDay.
 */
export function normalizeModelPlan(
  plan: ModelPlan,
  dates: string[],
  library: LibraryTask[],
  goals: string[],
  minutesPerDay: number,
  fixedMinutes: Record<string, number> = {},
): { rows: PlanRow[]; focus_label: string; focus_pct: number; repairs: string[] } {
  const lib = new Map(library.map((t) => [t.key, t]));
  const rows: PlanRow[] = [];
  const repairs: string[] = [];
  dates.forEach((date, i) => {
    const day = plan.days[i];
    const raw: PlanRow[] = [];
    for (const slot of SLOTS) {
      for (const item of day?.slots?.[slot] ?? []) {
        if ("task_key" in item) {
          const t = lib.get(item.task_key);
          if (!t) {
            repairs.push(`${date}: dropped unknown key ${item.task_key}`);
            continue;
          }
          raw.push({ ...fromLibrary(t, date), slot });
        } else {
          const title = text(item.title, 80);
          if (!title) continue;
          raw.push({
            date,
            slot,
            position: 0,
            title,
            one_line: text(item.one_line, 140) || title,
            why: text(item.why, 240) || "A small step toward your goal.",
            minutes: clampInt(item.minutes, 1, 120),
            xp: clampInt(item.xp, 10, 50),
            icon: text(item.icon, 32).toLowerCase().replace(/[^a-z0-9-]/g, "") || "star",
            kind: (KINDS as readonly string[]).includes(item.kind) ? item.kind : "do",
            goal: null,
            task_key: null,
          });
        }
      }
    }
    const pad = padKeys(library, goals, i + 1);
    const fixed = repairDay(raw, date, lib, minutesPerDay, pad, fixedMinutes[date] ?? 0);
    rows.push(...fixed.rows);
    repairs.push(...fixed.repairs);
  });
  const f = modelFocus(text(plan.focus_label, 40), rows, goals);
  return { rows, focus_label: f.label, focus_pct: f.pct, repairs };
}

/**
 * R1-9: the focus line ("Focus · Social Confidence · 61%") is counted from the plan's own
 * rows, never the model's guess (it said 73% where 17 of 28 tasks, 61%, were social). The
 * goal is the one the model's label names (social, fitness, mindset/focus, style/looks);
 * a label that names none is replaced by the label of the goal with the most tasks.
 */
export function modelFocus(label: string, rows: PlanRow[], goals: string[]): { label: string; goal: string; pct: number } {
  const l = label.toLowerCase();
  const named = /social/.test(l) ? "social" : /fitness|body|strength/.test(l) ? "fitness" : /mindset|focus|mind/.test(l) ? "mindset" : /style|looks|presence/.test(l) ? "looks" : null;
  if (named) return { label, goal: named, pct: focusShare(rows, named) };
  const counts = new Map<string, number>();
  for (const r of rows) if (r.goal && r.task_key !== EVENING_REVIEW) counts.set(r.goal, (counts.get(r.goal) ?? 0) + 1);
  const first = goals[0] ?? "mindset";
  const goal = [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] === first ? -1 : b[0] === first ? 1 : 0))[0]?.[0] ?? first;
  return { label: FOCUS_LABELS[goal] ?? "Confidence", goal, pct: focusShare(rows, goal) };
}

export const RECURRENCES = ["none", "daily", "weekdays", "weekly"] as const;
export type Recurrence = (typeof RECURRENCES)[number];

/** Dates in `week` (7 dates, Monday first) on which a task recurring from `from` falls, `from` onward. */
export function recurrenceDates(recurrence: Recurrence, from: string, week: string[], anchorWeekday = isoWeekday(from)): string[] {
  const onOrAfter = week.filter((d) => d >= from);
  switch (recurrence) {
    case "none":
      return week.includes(from) ? [from] : [];
    case "daily":
      return onOrAfter;
    case "weekdays":
      return onOrAfter.filter((d) => isoWeekday(d) <= 5);
    case "weekly":
      return onOrAfter.filter((d) => isoWeekday(d) === anchorWeekday);
  }
}

export { addDays };
