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

import { addDays, dayAria, localIso } from "./lib/days.ts";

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
 * Calendar K: the sample week's plan, Monday to Sunday: six library tasks a day (titles,
 * minutes and XP from migrations/0004_seed.sql), the evening review last, at most 155 XP.
 * `done` is the record of a day before today (the rest were missed); a day after today shows
 * the plan only; today shows TODAY above instead. `w` marks a workout task.
 */
type PlanTask = SampleTask & { w?: boolean };
const t = (title: string, min: number, xp: number, done: boolean, w = false): PlanTask => ({ title, min, xp, done, w });
const REVIEW = (done: boolean) => t("Evening review", 5, 20, done);
export const WEEK_PLAN: Array<Array<{ slot: string; tasks: PlanTask[] }>> = [
  [
    { slot: "Morning", tasks: [t("Wake at the same time", 1, 15, true), t("15-minute run", 15, 35, true, true)] },
    { slot: "Afternoon", tasks: [t("Make the call", 10, 30, true), t("Make a plan", 10, 35, true)] },
    { slot: "Evening", tasks: [t("Read 10 pages", 15, 20, true), REVIEW(true)] },
  ],
  [
    { slot: "Morning", tasks: [t("Voice practice", 10, 20, true), t("Do one hard thing", 20, 35, true)] },
    { slot: "Afternoon", tasks: [t("Casual conversation", 10, 30, true), t("Pull-up practice", 5, 25, false, true)] },
    { slot: "Evening", tasks: [t("Call a friend", 15, 25, true), REVIEW(true)] },
  ],
  [
    { slot: "Morning", tasks: [t("Meditate 10 minutes", 10, 25, true), t("25-minute focus block", 25, 30, true)] },
    { slot: "Afternoon", tasks: [t("Speak up in a group", 10, 25, true), t("Ask for feedback", 10, 30, true)] },
    { slot: "Evening", tasks: [t("Journal: your values", 15, 25, true), REVIEW(true)] },
  ],
  [
    { slot: "Morning", tasks: [t("20 push-ups", 5, 20, true, true), t("Do one hard thing", 20, 35, true)] },
    { slot: "Afternoon", tasks: [t("Make a plan", 10, 35, true), t("Give a genuine compliment", 5, 20, false)] },
    { slot: "Evening", tasks: [t("Stretch 10 minutes", 10, 15, false), REVIEW(true)] },
  ],
  [
    { slot: "Morning", tasks: [t("Meditate 10 minutes", 10, 25, true), t("25-minute focus block", 25, 30, true)] },
    { slot: "Afternoon", tasks: [t("Casual conversation", 10, 30, true), t("Make the call", 10, 30, true), t("Jump rope 5 minutes", 5, 20, false, true)] },
    { slot: "Evening", tasks: [REVIEW(true)] },
  ],
  [
    { slot: "Morning", tasks: [t("Wake at the same time", 1, 15, true), t("Home workout", 20, 40, true, true)] },
    { slot: "Afternoon", tasks: [t("Casual conversation", 10, 30, true), t("Ask one question", 5, 25, false)] },
    { slot: "Evening", tasks: [t("Stretch 10 minutes", 10, 15, false), REVIEW(false)] },
  ],
  [
    { slot: "Morning", tasks: [t("Morning sunlight", 10, 15, true), t("Do one hard thing", 20, 35, true)] },
    { slot: "Afternoon", tasks: [t("Make the call", 10, 30, true), t("Phone-free hour", 60, 30, true)] },
    { slot: "Evening", tasks: [t("Call a friend", 15, 25, true), REVIEW(true)] },
  ],
];

/** Focus minutes of each sample day (focus sessions are not plan tasks). */
const FOCUS_MIN = [25, 50, 0, 25, 50, 25, 25];

/**
 * The finished sample days, Monday to Sunday (only the ones before today are shown), from
 * WEEK_PLAN: tasks done of 6, the XP those tasks paid (at most 155), a workout done, focus minutes.
 */
const PAST: Array<{ done: number; xp: number; workout: boolean; focusMin: number }> = WEEK_PLAN.map((day, i) => {
  const all = day.flatMap((g) => g.tasks);
  const done = all.filter((x) => x.done);
  return { done: done.length, xp: done.reduce((s, x) => s + x.xp, 0), workout: done.some((x) => x.w), focusMin: FOCUS_MIN[i]! };
});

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

export type SampleStatus = "done" | "missed" | "todo" | "planned";
export type SampleDay = {
  date: string;
  when: "past" | "today" | "future";
  groups: Array<{ label: string; tasks: Array<{ key: string; title: string; minutes: number; xp: number; xp_earned: number; status: SampleStatus }> }>;
  /** "Tuesday 22 September, 5 of 6 done" */
  aria: string;
  /** "5/6" under the date (past days and today). */
  count: string;
};

/**
 * Calendar K: the seven days of the sample week on the visitor's own calendar. Before today:
 * the record (done or missed); today: the sample table above (done or open); after today:
 * the plan only (no status). Every day at most 6 tasks and 155 XP.
 */
export function sampleDays(now: Date = new Date()): SampleDay[] {
  const today = localIso(now);
  const monday = addDays(today, -weekdayIndex(now));
  const d = weekdayIndex(now);
  return WEEK_PLAN.map((plan, i) => {
    const date = addDays(monday, i);
    const when = i < d ? "past" : i > d ? "future" : "today";
    const src = when === "today" ? TODAY : plan;
    const groups = src.map((g) => ({
      label: g.slot,
      tasks: g.tasks.map((x, j) => {
        const status: SampleStatus = when === "future" ? "planned" : x.done ? "done" : when === "past" ? "missed" : "todo";
        return { key: `${g.slot}-${j}-${x.title}`, title: x.title, minutes: x.min, xp: x.xp, xp_earned: status === "done" ? x.xp : 0, status };
      }),
    }));
    const all = groups.flatMap((g) => g.tasks);
    const done = all.filter((x) => x.status === "done").length;
    const count = when === "future" ? null : { tasks: all.length, done };
    return { date, when, groups, aria: dayAria(date, today, count ?? { tasks: all.length, done: 0 }, false), count: count ? `${count.done}/${count.tasks}` : "" };
  });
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
    { n: "02", title: "Get a daily plan", text: "Three to six small tasks a day, fitted to the minutes you said you have. Each shows its XP; open one to see how long it takes." },
    { n: "03", title: "Watch your score change", text: "Every Monday the score is rebuilt from the tasks you did last week. Skip them and it drifts down." },
  ],
  today: TODAY,
  summary: {
    // Fix round 1 (R1-20): the % (tasks done) sits with the task count, not the XP.
    left: `${todaySoFar.done} of ${todaySoFar.total} done · ${todaySoFar.pct}%`,
    right: `${todaySoFar.xp} / ${todaySoFar.xpAll} XP`,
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
