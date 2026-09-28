// Calendar K: date helpers for the day row (Today and the landing sample). Dates are
// "YYYY-MM-DD" strings; the arithmetic is on UTC noon so no time zone moves a day.
// The range matches the server's GET /api/plan/day (src/lib/calendar.ts DAY_RANGE).

export const WEEKS_BACK = 52;
export const WEEKS_AHEAD = 4;

const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const parts = (date: string) => date.split("-").map(Number) as [number, number, number];
const at = (date: string) => {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d, 12));
};
const iso = (x: Date) => x.toISOString().slice(0, 10);

/** The visitor's own calendar date (browser clock), "YYYY-MM-DD". */
export function localIso(now: Date): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function addDays(date: string, n: number): string {
  const x = at(date);
  x.setUTCDate(x.getUTCDate() + n);
  return iso(x);
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayIdx(date: string): number {
  return (at(date).getUTCDay() + 6) % 7;
}

export function mondayOf(date: string): string {
  return addDays(date, -weekdayIdx(date));
}

export function weekOf(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** "Mon" */
export function shortDay(date: string): string {
  return SHORT[at(date).getUTCDay()]!;
}

/** "21" */
export function dayNum(date: string): string {
  return String(parts(date)[2]);
}

/** "Tuesday 22 September" (the day row's spoken label). */
export function longDay(date: string): string {
  const [, m, d] = parts(date);
  return `${LONG[at(date).getUTCDay()]} ${d} ${MONTH[m - 1]}`;
}

/** "Tue 22 Sep" */
export function midDay(date: string): string {
  const [, m, d] = parts(date);
  return `${SHORT[at(date).getUTCDay()]} ${d} ${MON[m - 1]}`;
}

/** "21-27 Sep", or "28 Sep-4 Oct" across a month. */
export function weekLabel(monday: string): string {
  const sun = addDays(monday, 6);
  const [, m1, d1] = parts(monday);
  const [, m2, d2] = parts(sun);
  return m1 === m2 ? `${d1}-${d2} ${MON[m2 - 1]}` : `${d1} ${MON[m1 - 1]}-${d2} ${MON[m2 - 1]}`;
}

/** The Mondays the row may show, seen from `today` (52 weeks back, 4 ahead). */
export function weekBounds(today: string): { first: string; last: string } {
  const m = mondayOf(today);
  return { first: addDays(m, -7 * WEEKS_BACK), last: addDays(m, 7 * WEEKS_AHEAD) };
}

/** The same weekday `weeks` whole weeks away. */
export function shiftWeeks(date: string, weeks: number): string {
  return addDays(date, 7 * weeks);
}

export type DayCount = { tasks: number; done: number } | null;

/**
 * The day row's spoken label: "Tuesday 22 September, 3 of 6 done", "…, today, 1 of 6 done",
 * "…, 6 tasks planned", "…, before you joined", "…, no plan yet", "…, no tasks". A day before
 * the account was made is "before you joined" even when the week's plan put tasks on it.
 */
export function dayAria(date: string, today: string, count: DayCount, beforeJoined: boolean): string {
  const name = longDay(date) + (date === today ? ", today" : "");
  if (beforeJoined) return `${name}, before you joined`;
  if (!count) return name;
  if (count.tasks === 0) return `${name}, ${date > today ? "no plan yet" : "no tasks"}`;
  if (date > today) return `${name}, ${count.tasks} ${count.tasks === 1 ? "task" : "tasks"} planned`;
  return `${name}, ${count.done} of ${count.tasks} done`;
}

/** What a future day with no plan says (spec: "Next week's plan is made on Monday.").
 *  Release 4 (R2-13): a week further ahead names its own dates, not "This week". */
export function noPlanLine(date: string, today: string): string {
  const m = mondayOf(date);
  if (m === addDays(mondayOf(today), 7)) return "Next week's plan is made on Monday.";
  if (m === mondayOf(today)) return `This week's plan is made on ${midDay(m)}.`;
  return `The plan for ${weekLabel(m)} is made on ${midDay(m)}.`;
}
