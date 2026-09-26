// Content the LIVE site shows that is not API data: the home page's sample tiles,
// taken from the look file (CONFIDENCE-OFFICIAL-LOOK-1). src/mock.ts (sample data for
// the app screens) is left out of the live build (8.34); this file is not.
//
// Part E (SIGNIN-CLEANUP-MARK-SPEC section E.8, 26 Sep 2026): every sample number adds up.
// - The sample day is a real plan day: at most 6 tasks (MAX_TASKS in src/lib/plan-shape.ts),
//   the evening review last, titles, minutes and XP from the task library (migrations/0004_seed.sql).
//   Its full day is 155 XP; "% done" is tasks done over tasks (donePct in src/lib/plans.ts).
// - The week follows the visitor's own calendar: "today" on the chart is today's weekday, the
//   days before it are finished sample days (each at most 155 XP), and the four weekly numbers
//   are the sums of those days plus today (sampleWeek below, tested in web/test/part-e.test.ts).
// - Rank times are at 155 XP a day: days = XP / 155 (the code has no daily XP cap; see PROGRESS Part E).

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_NAME = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A full sample day: every task of the plan done. */
export const FULL_DAY_XP = 155;

type SampleTask = { title: string; min: number; xp: number; done: boolean };
const TODAY: Array<{ slot: string; tasks: SampleTask[] }> = [
  {
    slot: "Morning",
    tasks: [
      { title: "Wake at the same time", min: 1, xp: 15, done: true },
      { title: "Home workout", min: 20, xp: 40, done: true },
    ],
  },
  {
    slot: "Afternoon",
    tasks: [
      { title: "Casual conversation", min: 10, xp: 30, done: true },
      { title: "Ask one question", min: 5, xp: 25, done: true },
    ],
  },
  {
    slot: "Evening",
    tasks: [
      { title: "Core circuit", min: 10, xp: 25, done: false },
      { title: "Evening review", min: 5, xp: 20, done: false },
    ],
  },
];

const allTasks = TODAY.flatMap((g) => g.tasks);
const doneTasks = allTasks.filter((t) => t.done);
/** Today so far, from the table above. */
export const todaySoFar = {
  done: doneTasks.length,
  total: allTasks.length,
  xp: doneTasks.reduce((s, t) => s + t.xp, 0),
  xpAll: allTasks.reduce((s, t) => s + t.xp, 0),
  minutes: allTasks.reduce((s, t) => s + t.min, 0),
  pct: Math.round((doneTasks.length / allTasks.length) * 100),
  workout: doneTasks.some((t) => /workout|circuit/i.test(t.title)),
  focusMin: 25,
};

/**
 * The finished sample days, Monday to Sunday (only the ones before today are shown):
 * tasks done of 6, the XP those tasks paid (at most 155), a logged workout, focus minutes.
 */
const PAST: Array<{ done: number; xp: number; workout: boolean; focusMin: number }> = [
  { done: 6, xp: 155, workout: true, focusMin: 25 },
  { done: 5, xp: 130, workout: false, focusMin: 50 },
  { done: 6, xp: 155, workout: false, focusMin: 0 },
  { done: 4, xp: 110, workout: true, focusMin: 25 },
  { done: 5, xp: 135, workout: false, focusMin: 50 },
  { done: 3, xp: 85, workout: true, focusMin: 25 },
  { done: 6, xp: 155, workout: false, focusMin: 25 },
];

/** Monday = 0 ... Sunday = 6. */
export function weekdayIndex(now: Date): number {
  return (now.getDay() + 6) % 7;
}

const n0 = (v: number) => v.toLocaleString("en-US");
export const hoursMinutes = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`);

/** The sample week as it stands today (the visitor's clock). */
export function sampleWeek(now: Date = new Date()) {
  const d = weekdayIndex(now);
  const past = PAST.slice(0, d);
  const values: Array<number | null> = [...past.map((p) => Math.round((p.done / 6) * 100)), todaySoFar.pct, ...Array(6 - d).fill(null)];
  const xp = past.reduce((s, p) => s + p.xp, 0) + todaySoFar.xp;
  const workouts = past.filter((p) => p.workout).length + (todaySoFar.workout ? 1 : 0);
  const focus = past.reduce((s, p) => s + p.focusMin, 0) + todaySoFar.focusMin;
  const aria = `Completion by day: ${values
    .slice(0, d + 1)
    .map((v, i) => `${DAY_NAME[i]} ${v} percent${i === d ? " so far" : ""}`)
    .join(", ")}`;
  return {
    today: d,
    values,
    labels: ["M", "T", "W", "T", "F", "S", "S"],
    aria,
    xp,
    workouts,
    focus,
    kv: [
      { label: "Streak", value: "23 days" },
      { label: "XP this week", value: n0(xp) },
      { label: "Workouts", value: `${workouts} of 4` },
      { label: "Focus kept", value: hoursMinutes(focus) },
    ],
  };
}

export const marketing = {
  /** The sample's date line: today's date (browser clock) and the sample's program day (BH-38, MW-4). */
  dateLine: (now: Date = new Date()): string => `${DOW[now.getDay()]} ${now.getDate()} ${MON[now.getMonth()]} · Day 23 of 66`,
  exampleTag: "Example: what your day looks like",
  /** The sign-in page's side tile (Part E took this row off the home page; $0 is said at its bottom).
   * 120 = rows of task_library, 66 = each program's days (migrations/0004_seed.sql). */
  facts: [
    { value: "120", caption: "daily tasks" },
    { value: "66", caption: "day programs" },
    { value: "7", caption: "coach tools" },
    { value: "$0", caption: "no card, no trial" },
  ],
  score: 71,
  delta: 4,
  bars: { fitness: 78, mindset: 70, social: 64, looks: 59 },
  how: [
    { n: "01", title: "Take the quiz", text: "20 questions, about three minutes: how you feel with people, how you train, sleep and use your phone. Your first score comes from the answers." },
    { n: "02", title: "Get a daily plan", text: "Three to six small tasks a day, fitted to the minutes you said you have. Each shows its time and its XP." },
    { n: "03", title: "Watch your score change", text: "Every Monday the score is rebuilt from the tasks you did last week. Skip them and it drifts down." },
  ],
  today: TODAY,
  summary: {
    left: `${todaySoFar.done} of ${todaySoFar.total} done`,
    right: `${todaySoFar.xp} / ${todaySoFar.xpAll} XP · ${todaySoFar.pct}%`,
  },
  ranks: [
    { lvl: "01", name: "Rookie", xp: "0", motto: "First steps" },
    { lvl: "02", name: "Bronze", xp: "500", motto: "Showing up" },
    { lvl: "03", name: "Silver", xp: "1,500", motto: "Habits daily" },
    { lvl: "04", name: "Gold", xp: "3,000", motto: "Weeks of work" },
    { lvl: "05", name: "Pro", xp: "5,000", motto: "Discipline over mood" },
    { lvl: "06", name: "Elite", xp: "8,000", motto: "Seven weeks strong" },
    { lvl: "07", name: "Prime", xp: "12,000", motto: "Built, not born" },
    { lvl: "08", name: "Titan", xp: "15,000", motto: "About three months" },
    { lvl: "09", name: "Legendary", xp: "25,000", motto: "Five months unbroken" },
    { lvl: "10", name: "Mythic", xp: "52,000", motto: "Eleven months unbroken" },
  ],
  xpLine: { rank: "Silver", xp: "2,340 XP", pct: 56, next: "660 to Gold" },
  faq: [
    { q: "Do I need a password?", a: "No. Type your email and we send a 6-digit code. Type the code and you are in, in the same tab." },
    { q: "What counts toward the score?", a: "The tasks of your plan that you tick off, by pillar: fitness, mindset and social. Looks is shown beside them but not counted in the score." },
    { q: "Can XP go down?", a: "No. XP only goes up. A missed day ends the streak, unless you spend that week's one freeze to cover it." },
    { q: "Does it work on my phone?", a: "Yes. It runs in the browser; add it to your home screen and it opens like an app." },
    { q: "Can I delete everything?", a: "Yes. Settings, Delete my account: your plan, history, photos and friends list are removed for good." },
  ],
};
