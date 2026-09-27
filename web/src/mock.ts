// Sample data (design spec §12). Every number and row the screens show without
// the API, taken from the look file first, then made up in the same style.
// Screens never import this directly: they go through src/data/<screen>.ts,
// which reads it when `?mock=1` is on.

// The home page's sample tiles (look-file content shown on the LIVE site) live in
// src/content.ts; re-exported here for the dev components page.
export { marketing } from "./content.ts";

export const legal = {
  terms: {
    title: "Terms of use",
    updated: "2026-09-22",
    markdown:
      "# Terms of use\n\n**Updated 2026-09-22.**\n\n1. **You must be 13 or older. If you are under 18, a parent or guardian must agree to these terms.** You tell us your age when you sign up. The app is closed until you do.\n2. **It is free.** There are no payments, subscriptions or ads.\n3. **The coach is an AI guess.** Scan scores, body-fat ranges, calories, posture notes, outfit\n   scores, speaking feedback, recipes and chat answers come from small AI models. They can be\n   wrong. They are not medical, nutritional or psychological advice.\n4. **Photos.** Only send photos of yourself, your food, your clothes or your ingredients.\n5. **Be kind.** Friend requests, challenges and usernames must not be used to harass anyone.\n",
  },
  privacy: {
    title: "Privacy",
    updated: "2026-09-22",
    markdown:
      "# Privacy\n\n**Updated 2026-09-22.**\n\n## What is stored\n- Your email, username, your age band (13 to 17, or 18 or older) and when you gave it, your time zone and your profile.\n- Your quiz answers, plans, tasks, journal entries, XP, streaks, badges and quests.\n\n## Photos\n- **If you are 13 to 17, no photos of you are taken or kept.** Physique, posture and outfit scans and progress photos are off until you are 18. Food and ingredient photos stay on.\n- A scan photo is **never stored** unless you ask for it.\n- Progress photos and your avatar are stored because saving them is the point of those actions.\n",
  },
};

/** Rows and values the component page draws (FULL-BUILD-SPEC §4 Phase B). */
export const samples = {
  friends: [
    { pos: 1, name: "priya", rank: "Gold", xp: 1320 },
    { pos: 2, name: "sam", rank: "Silver", xp: 1140, you: true },
    { pos: 3, name: "leo", rank: "Silver", xp: 980 },
    { pos: 4, name: null, rank: "Bronze", xp: 610 },
    { pos: 5, name: "maya", rank: "Bronze", xp: 450 },
  ],
  quests: [
    { title: "Finish 10 tasks", done: 7, target: 10, xp: 150 },
    { title: "Three workouts", done: 3, target: 3, xp: 150 },
    { title: "Five focus sessions", done: 2, target: 5, xp: 150 },
  ],
  xpWeeks: [320, 410, 380, 520, 610, 450, 700, 820, 760, 910, 1020, 1140],
  scoreWeeks: [52, 54, 55, 58, 57, 60, 62, 63, 66, 67, 69, 71],
  muscles: [
    { label: "Chest", value: 14 },
    { label: "Back", value: 12 },
    { label: "Legs", value: 11 },
    { label: "Shoulders", value: 8 },
    { label: "Arms", value: 6 },
    { label: "Core", value: 5 },
  ],
  badges: [
    { key: "first_task", name: "First task", earned: "Mon 7 Sep", how: "", cat: "Fitness" },
    { key: "first_workout", name: "First workout", earned: "Tue 8 Sep", how: "", cat: "Fitness" },
    { key: "streak_7", name: "Week strong", earned: "Mon 14 Sep", how: "", cat: "Fitness" },
    { key: "first_friend", name: "First friend", earned: "Fri 18 Sep", how: "", cat: "Social" },
    { key: "streak_30", name: "Month strong", earned: null, how: "Keep a 30-day streak", cat: "Fitness" },
    { key: "ten_friends", name: "Ten friends", earned: null, how: "Add 10 friends", cat: "Social" },
    { key: "outfit_8", name: "Sharp", earned: null, how: "Score 8 on an outfit", cat: "Appearance" },
    { key: "posture", name: "Stand tall", earned: null, how: "Run 5 posture checks", cat: "Appearance" },
  ],
  chat: [
    { id: "m1", role: "user" as const, text: "I skipped three days. How do I start again?" },
    { id: "m2", role: "coach" as const, text: "Start small today. Do the two shortest tasks on your plan and tick them. Tomorrow, add one more." },
    { id: "m3", role: "user" as const, text: "What if I miss again?" },
    { id: "m4", role: "coach" as const, text: "Use your freeze. One a week protects the streak, so one missed day", streaming: true },
  ],
  chatChips: ["Plan my week around exams", "I skipped three days", "Help me sleep earlier", "What should I eat after training", "How do I start a conversation", "Fix my posture at a desk"],
  physique: {
    overall: 7.4,
    bodyFat: "14-17%",
    strengths: ["Broad shoulders for your frame", "Even left and right", "Good upper back"],
    priorities: ["Build the lower chest", "Add calf volume", "Tighten the waist"],
    focus: "Four weeks of push, pull and legs, twice each. Walk 8,000 steps a day.",
  },
};

// ---------------------------------------------------------------------------
// Phase C: onboarding, Today, Ranks. Shapes follow app/API.md.

/** GET /api/quiz, copied from the seed (app/src/seed/quiz.json). */
export const quiz = {
  steps: [
    {"step": 1, "key": "age_band", "type": "single", "question": "How old are you?", "required": true, "options": ["under_13", "13_17", "18_plus"]},
    {"step": 2, "key": "goals", "type": "multi", "question": "What do you want to work on?", "required": true, "options": ["social", "fitness", "mindset", "looks"]},
    {"step": 3, "key": "confidence_now", "type": "scale", "question": "How confident do you feel today?", "required": true, "min": 1, "max": 10},
    {"step": 4, "key": "scary_situations", "type": "multi", "question": "Which situations make you nervous?", "required": false, "options": ["talking_to_strangers", "public_speaking", "dating", "phone_calls", "groups", "job_interviews", "the_gym", "saying_no"]},
    {"step": 5, "key": "speaking_confidence", "type": "scale", "question": "How confident are you speaking in front of people?", "required": true, "min": 1, "max": 10},
    {"step": 6, "key": "social_frequency", "type": "single", "question": "How often do you talk to someone new?", "required": false, "options": ["daily", "weekly", "monthly", "rarely"]},
    {"step": 7, "key": "gym_days", "type": "number", "question": "How many days a week do you work out?", "required": true, "min": 0, "max": 7},
    {"step": 8, "key": "workout_experience", "type": "single", "question": "How much training experience do you have?", "required": false, "options": ["none", "beginner", "intermediate", "advanced"]},
    {"step": 9, "key": "sleep_hours", "type": "number", "question": "How many hours do you sleep a night?", "required": true, "min": 3, "max": 12},
    {"step": 10, "key": "posture", "type": "multi", "question": "Any posture complaints?", "required": false, "options": ["none", "rounded_shoulders", "forward_head", "lower_back", "slouching"]},
    {"step": 11, "key": "height_weight", "type": "height_weight", "question": "Your height and weight (optional).", "required": false},
    {"step": 12, "key": "style_confidence", "type": "scale", "question": "How confident are you in your style?", "required": false, "min": 1, "max": 10},
    {"step": 13, "key": "phone_hours", "type": "number", "question": "How many hours a day are you on your phone?", "required": true, "min": 0, "max": 16},
    {"step": 14, "key": "distraction", "type": "single", "question": "What distracts you most?", "required": false, "options": ["social_media", "games", "videos", "news", "messages", "none"]},
    {"step": 15, "key": "stress_level", "type": "scale", "question": "How stressed do you feel most days?", "required": false, "min": 1, "max": 10},
    {"step": 16, "key": "chronotype", "type": "single", "question": "Are you a morning person or a night person?", "required": false, "options": ["morning", "night", "neither"]},
    {"step": 17, "key": "minutes_per_day", "type": "single", "question": "How many minutes a day can you give?", "required": true, "options": [10, 20, 30, 45, 60]},
    {"step": 18, "key": "name", "type": "text", "question": "What should we call you?", "required": false, "max_length": 60},
    {"step": 19, "key": "confident_you_text", "type": "text", "question": "What does the confident you look like?", "required": false, "max_length": 500},
    {"step": 20, "key": "program", "type": "single", "question": "Pick a starter program.", "required": true, "options": ["foundation-fitness", "social-starter", "mindset-reset"]},
  ],
};

/** A finished quiz, for the result and account screens in mock mode. */
export const quizAnswers = {
  age_band: "18_plus",
  goals: ["social", "fitness"],
  confidence_now: 5,
  scary_situations: ["public_speaking", "groups"],
  speaking_confidence: 4,
  social_frequency: "weekly",
  gym_days: 3,
  workout_experience: "beginner",
  sleep_hours: 7,
  posture: ["rounded_shoulders"],
  style_confidence: 6,
  phone_hours: 4,
  distraction: "social_media",
  stress_level: 5,
  chronotype: "morning",
  minutes_per_day: 30,
  name: "Sam",
  program: "foundation-fitness",
};

const T = (id: string, slot: "morning" | "afternoon" | "evening", position: number, title: string, minutes: number, xp: number, done: boolean, why: string, kind = "do", one_line = "") => ({
  id,
  date: "2026-09-23",
  slot,
  title,
  one_line,
  why,
  minutes,
  xp,
  icon: "star",
  kind,
  goal: "fitness",
  position,
  task_key: null,
  custom: false,
  recurrence: "none" as const,
  status: done ? "done" : "todo",
});

/** GET /api/plan/today on Wed 23 Sep, day 23 of Foundation Fitness (the look file's day). */
export const planToday = {
  date: "2026-09-23",
  week_start: "2026-09-21",
  plan_id: "mock-plan",
  source: "model",
  focus_label: "Social Confidence",
  focus_pct: 85,
  completion_pct: 44,
  week: [
    { date: "2026-09-21", done_pct: 100, tasks: 6, done: 6 },
    { date: "2026-09-22", done_pct: 86, tasks: 7, done: 6 },
    { date: "2026-09-23", done_pct: 44, tasks: 9, done: 4 },
    { date: "2026-09-24", done_pct: 0, tasks: 6, done: 0 },
    { date: "2026-09-25", done_pct: 0, tasks: 6, done: 0 },
    { date: "2026-09-26", done_pct: 0, tasks: 6, done: 0 },
    { date: "2026-09-27", done_pct: 0, tasks: 6, done: 0 },
  ],
  joined_on: "2026-09-01",
  slots: {
    morning: [
      T("m1", "morning", 0, "Wake at the same time", 1, 15, true, "A fixed wake time sets your sleep and your mood for the day."),
      T("m2", "morning", 1, "Make your bed", 2, 10, true, "One finished thing before nine. It sets the tone."),
      T("m3", "morning", 2, "Protein breakfast", 10, 15, true, "Protein early keeps you full and helps you train."),
    ],
    afternoon: [
      T("a1", "afternoon", 0, "Casual conversation", 10, 30, true, "Small talk is a skill. Reps make it easy."),
      T("a2", "afternoon", 1, "Firm greeting", 5, 15, false, "A steady hello sets how the rest of the talk goes. It takes five seconds and gets easier every time."),
      T("a3", "afternoon", 2, "Self-talk check", 5, 15, false, "Catch one harsh thought and say it the way a friend would.", "journal", "Write the thought and the kinder version"),
    ],
    evening: [
      T("e1", "evening", 0, "Core circuit", 10, 25, false, "A strong middle holds your posture all day."),
      T("e2", "evening", 1, "4-7-8 breathing", 3, 15, false, "Long out-breaths slow the heart and help you sleep.", "breathing", "Four rounds before sleep"),
      T("e3", "evening", 2, "Plan tomorrow's outfit", 5, 15, false, "One less choice in the morning. You leave looking put together."),
    ],
  },
  program: {
    program: { slug: "foundation-fitness", name: "Foundation Fitness", days: 66, goal: "fitness", description: "", started_on: "2026-09-01" },
    day: 23,
    days: 66,
    pct: 35,
  },
  rank: { level: 3, rank_name: "Silver", motto: "Habits daily", xp_total: 2340, next_rank: "Gold", xp_to_next: 660, pct: 56 },
  streak: 23,
  confidence: { score: 71, delta_vs_last_week: 4, bars: { fitness: 78, mindset: 70, social: 64, looks: 59 } },
  week_totals: { streak_days: 23, xp_this_week: 1140, workouts_done: 3, workouts_goal: 4, focus_minutes: 170 },
};

/** GET /api/quests. */
export const quests = {
  week_start: "2026-09-21",
  max_active: 6,
  items: [
    { key: "tasks_20", title: "20 tasks done", description: "Complete 20 plan tasks this week.", metric: "tasks", target: 20, progress: 13, xp: 150, completed_at: null, custom: false },
    { key: "workouts_3", title: "3 workouts", description: "Finish 3 logged workouts this week.", metric: "workouts", target: 3, progress: 3, xp: 150, completed_at: "2026-09-23T08:10:00.000Z", custom: false },
    { key: "conversations_5", title: "Start 5 conversations", description: "Complete 5 social tasks this week.", metric: "conversations", target: 5, progress: 2, xp: 150, completed_at: null, custom: false },
  ],
};

const RANK_ROWS: Array<[string, number, string]> = [
  ["Rookie", 0, "First steps"],
  ["Bronze", 500, "Showing up"],
  ["Silver", 1500, "Habits daily"],
  ["Gold", 3000, "Weeks of work"],
  ["Pro", 5000, "Discipline over mood"],
  ["Elite", 8000, "Seven weeks strong"],
  ["Prime", 12000, "Built, not born"],
  ["Titan", 15000, "About three months"],
  ["Legendary", 25000, "Five months unbroken"],
  ["Mythic", 52000, "Eleven months unbroken"],
];

/** GET /api/xp for a given total (Silver 2,340 in the look file). */
export function xpFor(total: number) {
  let at = 0;
  RANK_ROWS.forEach(([, min], i) => {
    if (total >= min) at = i;
  });
  const cur = RANK_ROWS[at]!;
  const next = RANK_ROWS[at + 1];
  const pct = next ? Math.floor(((total - cur[1]) / (next[1] - cur[1])) * 100) : 100;
  return {
    total,
    level: at + 1,
    rank_name: cur[0],
    motto: cur[2],
    next_rank: next ? next[0] : null,
    xp_to_next: next ? next[1] - total : 0,
    pct,
    ranks: RANK_ROWS.map(([name, min_xp, motto], i) => ({ level: i + 1, name, min_xp, motto, reached: i <= at, current: i === at })),
  };
}

const B = (key: string, name: string, description: string, category: string, earned_at: string | null = null) => ({ key, name, description, category, earned_at });

/** GET /api/badges: the 24 seed badges, 7 earned. */
export const badges = {
  earned: 7,
  total: 24,
  items: [
    B("first_workout", "First Workout", "Finish your first logged workout.", "fitness", "2026-09-08T18:00:00.000Z"),
    B("workouts_10", "Ten Workouts", "Finish 10 logged workouts.", "fitness"),
    B("workouts_50", "Fifty Workouts", "Finish 50 logged workouts.", "fitness"),
    B("first_fitness_task", "First Rep", "Complete your first fitness task.", "fitness", "2026-09-01T08:00:00.000Z"),
    B("fitness_tasks_25", "Showing Up", "Complete 25 fitness tasks.", "fitness", "2026-09-19T08:00:00.000Z"),
    B("fitness_tasks_100", "Built Different", "Complete 100 fitness tasks.", "fitness"),
    B("first_focus", "Locked In", "Complete your first focus session.", "fitness", "2026-09-10T20:00:00.000Z"),
    B("first_physique_scan", "Baseline", "Run your first physique scan.", "fitness"),
    B("first_conversation", "Ice Breaker", "Complete your first social task.", "social", "2026-09-02T13:00:00.000Z"),
    B("conversations_10", "10 Conversations", "Complete 10 social tasks.", "social"),
    B("conversations_50", "Socialite", "Complete 50 social tasks.", "social"),
    B("first_voice", "Found Your Voice", "Finish your first voice coach session.", "social"),
    B("voice_10", "Smooth Talker", "Finish 10 voice coach sessions.", "social"),
    B("first_quest", "Quest Complete", "Complete your first weekly quest.", "social"),
    B("quests_10", "Quest Master", "Complete 10 weekly quests.", "social"),
    B("first_friend", "Squad", "Add your first friend.", "social"),
    B("first_task", "Day One", "Complete your first task.", "appearance", "2026-09-01T07:30:00.000Z"),
    B("tasks_100", "Hundred Club", "Complete 100 tasks.", "appearance"),
    B("streak_3", "3-Day Streak", "Keep a 3-day streak.", "appearance", "2026-09-03T21:00:00.000Z"),
    B("streak_7", "7-Day Streak", "Keep a 7-day streak.", "appearance"),
    B("streak_30", "30-Day Streak", "Keep a 30-day streak.", "appearance"),
    B("first_outfit_8", "Dressed to Impress", "Score 8 or more on an outfit scan.", "appearance"),
    B("journal_10", "Reflective", "Write 10 journal entries.", "appearance"),
    B("rank_gold", "Gold Rank", "Reach Gold rank.", "appearance"),
  ],
};

/** GET /api/streak. */
export const streak = { current: 23, longest: 23, last_active_date: "2026-09-22", freeze_available: true, freezes_used: 1 };

/** GET /api/streak/calendar for any month: active up to the 22nd, the 9th frozen. */
export function calendarFor(month: string, today = "2026-09-23") {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days = [];
  for (let d = 1; d <= n; d++) {
    const date = `${month}-${String(d).padStart(2, "0")}`;
    const past = date < today;
    const frozen = month === "2026-09" && d === 9;
    const active = past && !frozen && !(month === "2026-09" && d === 10);
    days.push({ date, tasks_done: active ? 5 : 0, active, frozen });
  }
  return { month, days };
}

/** The date "today" is in mock mode (the look file's day). */
export const MOCK_TODAY = "2026-09-23";

// ---------------------------------------------------------------------------
// Calendar K: GET /api/plan/day in mock mode. Sam joined on 1 Sep (day 1 of 66); this week's
// Monday and Tuesday match planToday.week (6 of 6, 6 of 7); 9 and 10 Sep match the streak
// calendar (frozen, inactive: nothing done); later days of this week are planned; next week
// has no plan yet (made on Monday).

export const MOCK_JOINED = "2026-09-01";

/** Library tasks (titles, minutes, XP from migrations/0004_seed.sql). */
const DAY_POOL: Array<[slot: "morning" | "afternoon" | "evening", title: string, minutes: number, xp: number]> = [
  ["morning", "Wake at the same time", 1, 15],
  ["morning", "Home workout", 20, 40],
  ["morning", "Meditate 10 minutes", 10, 25],
  ["morning", "Protein breakfast", 10, 15],
  ["afternoon", "Casual conversation", 10, 30],
  ["afternoon", "Ask one question", 5, 25],
  ["afternoon", "Give a genuine compliment", 5, 20],
  ["afternoon", "20-minute walk", 20, 25],
  ["evening", "Core circuit", 10, 25],
  ["evening", "Read 10 pages", 15, 20],
  ["evening", "Stretch 10 minutes", 10, 15],
];
const EVENING_REVIEW: [slot: "evening", title: string, minutes: number, xp: number] = ["evening", "Evening review", 5, 20];
const DONE_BY_WEEKDAY = [6, 5, 6, 4, 5, 3, 6];

const isoAdd = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const wdIdx = (date: string) => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
const mondayIso = (date: string) => isoAdd(date, -wdIdx(date));
const SLOT_ORDER = { morning: 0, afternoon: 1, evening: 2 } as const;

function mockDayTasks(date: string) {
  const when = date < MOCK_TODAY ? "past" : date > MOCK_TODAY ? "future" : "today";
  if (when === "today") {
    return (["morning", "afternoon", "evening"] as const).flatMap((s) =>
      planToday.slots[s].map((t) => ({ ...t, status: t.status as string, xp_earned: t.status === "done" ? t.xp : 0 })),
    );
  }
  if (date < MOCK_JOINED || mondayIso(date) > mondayIso(MOCK_TODAY)) return [];
  const n = date === "2026-09-22" ? 7 : 6;
  const seed = Number(date.slice(8, 10));
  const picks = Array.from({ length: n - 1 }, (_, i) => DAY_POOL[(seed + i * 2) % DAY_POOL.length]!);
  const rows = [...picks.sort((a, b) => SLOT_ORDER[a[0]] - SLOT_ORDER[b[0]]), EVENING_REVIEW];
  const done = when === "future" ? 0 : date === "2026-09-22" ? 6 : date === "2026-09-09" || date === "2026-09-10" ? 0 : DONE_BY_WEEKDAY[wdIdx(date)]!;
  // Missed tasks are the day's last ones (the evening goes first); of two or more, the first is skipped.
  return rows.map(([slot, title, minutes, xp], i) => {
    const status = when === "future" ? "planned" : i < done ? "done" : i === done && n - done >= 2 ? "skipped" : "missed";
    return { ...T(`k${date.replace(/-/g, "")}${i}`, slot, i, title, minutes, xp, false, ""), date, status, xp_earned: status === "done" ? xp : 0 };
  });
}

function mockSummary(tasks: Array<{ status: string; xp: number; xp_earned: number }>) {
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

/** GET /api/plan/day?date= on Wed 23 Sep (mock). */
export function planDayFor(date: string) {
  const weekStart = mondayIso(date);
  const whenOf = (d: string) => (d < MOCK_TODAY ? "past" : d > MOCK_TODAY ? "future" : "today");
  const tasks = mockDayTasks(date);
  const slots = { morning: [] as typeof tasks, afternoon: [] as typeof tasks, evening: [] as typeof tasks };
  for (const t of tasks) slots[t.slot].push(t);
  const hasPlan = weekStart >= mondayIso(MOCK_JOINED) && weekStart <= mondayIso(MOCK_TODAY);
  const monday = mondayIso(MOCK_TODAY);
  return {
    date,
    today: MOCK_TODAY,
    when: whenOf(date),
    week_start: weekStart,
    joined_on: MOCK_JOINED,
    before_joined: date < MOCK_JOINED,
    range: { from: isoAdd(monday, -364), to: isoAdd(monday, 34) },
    plan: hasPlan ? { id: `mock-plan-${weekStart}`, source: "model", focus_label: "Social Confidence", focus_pct: 85 } : null,
    week: Array.from({ length: 7 }, (_, i) => {
      const d = isoAdd(weekStart, i);
      return { date: d, when: whenOf(d), before_joined: d < MOCK_JOINED, ...mockSummary(mockDayTasks(d)) };
    }),
    slots,
    summary: mockSummary(tasks),
  };
}

// ---------------------------------------------------------------------------
// Phase D: Train, live workout, picker, Focus, Breathing. Shapes follow app/API.md.

type ExRow = [string, string, string, string, "r" | "t" | "d", 0 | 1];
/** A part of GET /api/exercises (75 of the 200 seed rows, every third plus the ones the samples use). */
const EX_ROWS: ExRow[] = [
["barbell_bench_press","Barbell Bench Press","chest","barbell","r",0],
["close_grip_bench_press","Close-Grip Bench Press","triceps","barbell","r",0],
["decline_dumbbell_press","Decline Dumbbell Press","chest","dumbbell","r",0],
["dumbbell_pullover","Dumbbell Pullover","chest","dumbbell","r",0],
["smith_machine_bench_press","Smith Machine Bench Press","chest","machine","r",0],
["high_to_low_cable_fly","High-to-Low Cable Fly","chest","cable","r",0],
["push_up","Push-Up","chest","bodyweight","r",1],
["decline_push_up","Decline Push-Up","chest","bodyweight","r",1],
["chest_dip","Chest Dip","chest","bodyweight","r",1],
["deadlift","Deadlift","back","barbell","r",0],
["barbell_row","Barbell Row","back","barbell","r",0],
["rack_pull","Rack Pull","back","barbell","r",0],
["renegade_row","Renegade Row","back","dumbbell","r",0],
["straight_arm_pulldown","Straight-Arm Pulldown","back","cable","r",0],
["machine_row","Machine Row","back","machine","r",0],
["pull_up","Pull-Up","back","bodyweight","r",1],
["chin_up","Chin-Up","back","bodyweight","r",1],
["band_row","Band Row","back","band","r",0],
["kettlebell_deadlift","Kettlebell Deadlift","glutes","kettlebell","r",0],
["overhead_press","Overhead Press","shoulders","barbell","r",0],
["barbell_upright_row","Barbell Upright Row","shoulders","barbell","r",0],
["lateral_raise","Lateral Raise","shoulders","dumbbell","r",0],
["dumbbell_upright_row","Dumbbell Upright Row","shoulders","dumbbell","r",0],
["cable_lateral_raise","Cable Lateral Raise","shoulders","cable","r",0],
["pike_push_up","Pike Push-Up","shoulders","bodyweight","r",1],
["band_lateral_raise","Band Lateral Raise","shoulders","band","r",0],
["barbell_curl","Barbell Curl","biceps","barbell","r",0],
["dumbbell_curl","Dumbbell Curl","biceps","dumbbell","r",0],
["concentration_curl","Concentration Curl","biceps","dumbbell","r",0],
["rope_hammer_curl","Rope Hammer Curl","biceps","cable","r",0],
["skull_crusher","Skull Crusher","triceps","barbell","r",0],
["tricep_pushdown","Tricep Pushdown","triceps","cable","r",0],
["machine_tricep_dip","Machine Tricep Dip","triceps","machine","r",0],
["tricep_dip","Tricep Dip","triceps","bodyweight","r",1],
["band_tricep_pushdown","Band Tricep Pushdown","triceps","band","r",0],
["dumbbell_wrist_curl","Dumbbell Wrist Curl","forearms","dumbbell","r",0],
["dead_hang","Dead Hang","forearms","bodyweight","t",1],
["barbell_shrug","Barbell Shrug","traps","barbell","r",0],
["back_squat","Back Squat","quads","barbell","r",0],
["front_squat","Front Squat","quads","barbell","r",0],
["barbell_step_up","Barbell Step-Up","quads","barbell","r",0],
["walking_lunge","Walking Lunge","quads","dumbbell","r",0],
["leg_press","Leg Press","quads","machine","r",0],
["smith_machine_squat","Smith Machine Squat","quads","machine","r",0],
["pistol_squat","Pistol Squat","quads","bodyweight","r",1],
["band_squat","Band Squat","quads","band","r",0],
["romanian_deadlift","Romanian Deadlift","hamstrings","barbell","r",0],
["dumbbell_romanian_deadlift","Dumbbell Romanian Deadlift","hamstrings","dumbbell","r",0],
["seated_leg_curl","Seated Leg Curl","hamstrings","machine","r",0],
["band_leg_curl","Band Leg Curl","hamstrings","band","r",0],
["barbell_glute_bridge","Barbell Glute Bridge","glutes","barbell","r",0],
["cable_kickback","Cable Kickback","glutes","cable","r",0],
["hip_adduction_machine","Hip Adduction Machine","quads","machine","r",0],
["donkey_kick","Donkey Kick","glutes","bodyweight","r",1],
["kettlebell_sumo_squat","Kettlebell Sumo Squat","glutes","kettlebell","r",0],
["dumbbell_calf_raise","Dumbbell Calf Raise","calves","dumbbell","r",0],
["crunch","Crunch","abs","bodyweight","r",1],
["plank","Plank","abs","bodyweight","t",1],
["hollow_hold","Hollow Hold","abs","bodyweight","t",1],
["mountain_climber","Mountain Climber","abs","bodyweight","t",1],
["v_up","V-Up","abs","bodyweight","r",1],
["cable_crunch","Cable Crunch","abs","cable","r",0],
["kettlebell_turkish_get_up","Kettlebell Turkish Get-Up","abs","kettlebell","r",0],
["russian_twist","Russian Twist","obliques","bodyweight","r",1],
["dumbbell_side_bend","Dumbbell Side Bend","obliques","dumbbell","r",0],
["superman","Superman","lower_back","bodyweight","r",1],
["power_clean","Power Clean","full_body","barbell","r",0],
["snatch","Snatch","full_body","barbell","r",0],
["man_maker","Man Maker","full_body","dumbbell","r",0],
["kettlebell_clean_and_press","Kettlebell Clean and Press","full_body","kettlebell","r",0],
["running","Running","cardio","bodyweight","d",1],
["cycling","Cycling","cardio","machine","d",0],
["stair_climber","Stair Climber","cardio","machine","t",0],
["high_knees","High Knees","cardio","bodyweight","t",1],
["assault_bike","Assault Bike","cardio","machine","t",0]
];
const KIND = { r: "reps", t: "time", d: "distance" } as const;
export const exercises = {
  items: EX_ROWS.map(([key, name, muscle_group, equipment, k, bw]) => ({ key, name, muscle_group, secondary_muscles: [] as string[], equipment, kind: KIND[k], bodyweight: bw === 1 })),
  muscles: ["abs", "back", "biceps", "calves", "cardio", "chest", "forearms", "full_body", "glutes", "hamstrings", "lower_back", "obliques", "quads", "shoulders", "traps", "triceps"],
  equipment: ["barbell", "dumbbell", "machine", "cable", "band", "kettlebell", "bodyweight"],
};

const RX = (key: string, name: string, position: number, sets: number, reps: number, kg: number | null, rest = 90) => ({
  exercise_key: key,
  position,
  target_sets: sets,
  target_reps: reps,
  target_weight_kg: kg,
  rest_seconds: rest,
  name,
});

/** GET /api/routines. */
export const routines = {
  items: [
    {
      id: "r-push",
      name: "Push day",
      notes: null,
      last_used_at: "2026-09-21T17:40:00.000Z",
      created_at: "2026-09-01T17:00:00.000Z",
      updated_at: "2026-09-21T17:40:00.000Z",
      exercises: [RX("barbell_bench_press", "Barbell Bench Press", 0, 4, 8, 65), RX("overhead_press", "Overhead Press", 1, 3, 6, 40, 120), RX("tricep_dip", "Tricep Dip", 2, 3, 10, null), RX("push_up", "Push-Up", 3, 2, 15, null)],
    },
    {
      id: "r-pull",
      name: "Pull day",
      notes: null,
      last_used_at: "2026-09-22T17:30:00.000Z",
      created_at: "2026-09-01T17:05:00.000Z",
      updated_at: "2026-09-22T17:30:00.000Z",
      exercises: [RX("deadlift", "Deadlift", 0, 3, 5, 110, 150), RX("barbell_row", "Barbell Row", 1, 3, 8, 60), RX("pull_up", "Pull-Up", 2, 3, 8, null), RX("dead_hang", "Dead Hang", 3, 2, 1, null, 60)],
    },
    {
      id: "r-legs",
      name: "Legs",
      notes: null,
      last_used_at: "2026-09-23T07:10:00.000Z",
      created_at: "2026-09-01T17:10:00.000Z",
      updated_at: "2026-09-23T07:10:00.000Z",
      exercises: [RX("back_squat", "Back Squat", 0, 4, 5, 90, 150), RX("romanian_deadlift", "Romanian Deadlift", 1, 3, 8, 70), RX("plank", "Plank", 2, 3, 1, null, 60)],
    },
  ],
};

const W = (id: string, routine_id: string | null, date: string, start: string, mins: number, vol: number, sets: number) => ({
  id,
  routine_id,
  date,
  started_at: `${date}T${start}:00.000Z`,
  ended_at: new Date(Date.parse(`${date}T${start}:00.000Z`) + mins * 60_000).toISOString(),
  notes: null,
  total_volume_kg: vol,
  total_sets: sets,
  status: "finished",
  duration_min: mins,
});

/** GET /api/workouts: this month's finished workouts, newest first. */
export const workouts = {
  items: [
    W("w9", "r-legs", "2026-09-23", "07:10", 48, 4380, 10),
    W("w8", "r-pull", "2026-09-22", "17:30", 52, 4210, 11),
    W("w7", "r-push", "2026-09-21", "17:40", 55, 3890, 12),
    W("w6", "r-legs", "2026-09-18", "07:05", 46, 4120, 10),
    W("w5", "r-pull", "2026-09-16", "17:20", 50, 3980, 11),
    W("w4", "r-push", "2026-09-14", "17:35", 53, 3720, 12),
    W("w3", "r-legs", "2026-09-10", "07:00", 45, 3900, 10),
    W("w2", "r-pull", "2026-09-08", "17:25", 49, 3610, 11),
    W("w1", "r-push", "2026-09-02", "17:30", 51, 3350, 12),
  ],
  next_cursor: null,
};

/** GET /api/workouts/stats. */
export const workoutStats = {
  weeks: ["2026-07-06", "2026-07-13", "2026-07-20", "2026-07-27", "2026-08-03", "2026-08-10", "2026-08-17", "2026-08-24", "2026-08-31", "2026-09-07", "2026-09-14", "2026-09-21"],
  weekly_volume: [6200, 7100, 0, 8300, 9050, 8800, 9900, 10400, 3350, 7510, 11820, 12480].map((v, i) => ({
    week_start: ["2026-07-06", "2026-07-13", "2026-07-20", "2026-07-27", "2026-08-03", "2026-08-10", "2026-08-17", "2026-08-24", "2026-08-31", "2026-09-07", "2026-09-14", "2026-09-21"][i]!,
    volume_kg: v,
    workouts: v ? 3 : 0,
    sets: v ? 33 : 0,
  })),
  by_muscle: {
    chest: { sets: 42, volume_kg: 16400 },
    back: { sets: 38, volume_kg: 15100 },
    quads: { sets: 34, volume_kg: 17800 },
    shoulders: { sets: 24, volume_kg: 5900 },
    triceps: { sets: 21, volume_kg: 0 },
    hamstrings: { sets: 18, volume_kg: 7400 },
    abs: { sets: 12, volume_kg: 0 },
    biceps: { sets: 9, volume_kg: 1300 },
  } as Record<string, { sets: number; volume_kg: number }>,
  bests: [
    { exercise_key: "deadlift", name: "Deadlift", weight_kg: 120, reps: 5 },
    { exercise_key: "back_squat", name: "Back Squat", weight_kg: 90, reps: 5 },
    { exercise_key: "romanian_deadlift", name: "Romanian Deadlift", weight_kg: 75, reps: 8 },
    { exercise_key: "barbell_bench_press", name: "Barbell Bench Press", weight_kg: 70, reps: 8 },
    { exercise_key: "barbell_row", name: "Barbell Row", weight_kg: 62.5, reps: 8 },
    { exercise_key: "overhead_press", name: "Overhead Press", weight_kg: 42.5, reps: 6 },
    { exercise_key: "push_up", name: "Push-Up", weight_kg: 0, reps: 22 },
    { exercise_key: "pull_up", name: "Pull-Up", weight_kg: 0, reps: 9 },
  ],
};

/** GET /api/workouts/calendar?month= (the days above; other months are empty). */
export function workoutCalendarFor(month: string) {
  const days = workouts.items
    .filter((w) => w.date.startsWith(month))
    .map((w) => ({ date: w.date, workouts: 1, volume_kg: w.total_volume_kg, sets: w.total_sets }))
    .sort((a, b) => a.date.localeCompare(b.date));
  return { month, days, total: days.length };
}

/** GET /api/bodyweight: 90 days, a weigh-in about every third day. */
export const bodyweight = (() => {
  const items: Array<{ id: string; date: string; weight_kg: number }> = [];
  const end = Date.UTC(2026, 8, 23);
  for (let i = 0, n = 0; i <= 88; i += 3, n++) {
    const date = new Date(end - (88 - i) * 86_400_000).toISOString().slice(0, 10);
    const w = 80.6 - (i / 88) * 2.4 + (n % 3 === 0 ? 0.3 : n % 3 === 1 ? -0.2 : 0);
    items.push({ id: `bw${n}`, date, weight_kg: Math.round(w * 10) / 10 });
  }
  items[items.length - 1]!.weight_kg = 78.2;
  return { from: items[0]!.date, to: "2026-09-23", items, latest: items[items.length - 1]! };
})();

/** GET /api/progress-photos (no image bytes in sample mode). */
export const progressPhotos = {
  items: [
    { id: "pp3", kind: "physique", taken_on: "2026-09-21", note: null, created_at: "2026-09-21T08:00:00.000Z", mime: "image/jpeg", bytes: 182000, url: null, expires_at: "2026-09-23T09:00:00.000Z" },
    { id: "pp2", kind: "physique", taken_on: "2026-09-07", note: null, created_at: "2026-09-07T08:00:00.000Z", mime: "image/jpeg", bytes: 176000, url: null, expires_at: "2026-09-23T09:00:00.000Z" },
    { id: "pp1", kind: "physique", taken_on: "2026-08-24", note: null, created_at: "2026-08-24T08:00:00.000Z", mime: "image/jpeg", bytes: 171000, url: null, expires_at: "2026-09-23T09:00:00.000Z" },
  ],
};

/** GET /api/focus/settings, /api/focus/journey, /api/focus/sessions. */
export const focusSettings = { settings: { daily_goal: 6, default_length: 25 }, lengths: [25, 50, 90] };
export const focusJourney = {
  today_exercises: 2,
  goal: 6,
  total_exercises: 148,
  streak_days: 12,
  encouragement: "4 more to hit today's goal of 6.",
  last_exercise_at: "2026-09-23T14:20:00",
};
const FS = (id: string, date: string, len: number, status: string, result: string, xp: number, start: string) => ({
  id,
  length_min: len,
  date,
  started_at: `${date}T${start}:00.000Z`,
  ended_at: `${date}T${start}:00.000Z`,
  status,
  elapsed_seconds: len * 60,
  visible_seconds: len * 60,
  visible_pct: status === "done" ? 100 : 62,
  ends_at: `${date}T${start}:00.000Z`,
  xp_awarded: xp,
  exercises_done: status === "broken" ? 1 : 0,
  result,
});
export const focusSessions = {
  items: [
    FS("f6", "2026-09-23", 25, "done", "done", 30, "13:50"),
    FS("f5", "2026-09-23", 50, "broken", "break", 10, "10:05"),
    FS("f4", "2026-09-22", 25, "done", "done", 30, "15:10"),
    FS("f3", "2026-09-22", 90, "failed", "left_early", 0, "09:00"),
    FS("f2", "2026-09-21", 25, "done", "done", 30, "16:30"),
    FS("f1", "2026-09-20", 50, "done", "done", 30, "11:00"),
  ],
};

// ---------------------------------------------------------------------------
// Phase E: coach, scans, voice, chat, recipes, stats. Shapes follow app/API.md §4.11, §4.13.

/** GET /api/usage. */
export const usage = {
  date: "2026-09-23",
  usage: {
    scan: { used: 2, limit: 10, left: 8 },
    chat: { used: 4, limit: 60, left: 56 },
    voice: { used: 1, limit: 5, left: 4 },
    plan_regen: { used: 0, limit: 1, left: 1 },
    recipe: { used: 0, limit: 5, left: 5 },
  },
};

/** One sample result per scan kind (the POST answers' `result`). */
export const scanResults = {
  physique: {
    overall: 7,
    body_fat_range: "14–17%",
    strengths: ["Broad shoulders for your frame", "Even left and right", "Upright stance"],
    priorities: ["Build the lower chest with incline presses", "Add calf work twice a week", "Tighten the waist with daily walks"],
    four_week_focus: "Four weeks of push, pull and legs, twice each. Walk 8,000 steps a day and keep protein at every meal.",
    disclaimer: "AI guess, not medical advice.",
  },
  food: {
    items: [
      { name: "Scrambled eggs", grams: 120, calories: 180 },
      { name: "Wholegrain toast, buttered", grams: 70, calories: 210 },
      { name: "Latte", grams: 240, calories: 150 },
    ],
    calories: 540,
    protein_g: 28,
    carbs_g: 48,
    fat_g: 23,
    confidence: "high",
    tip: "Add a piece of fruit to bring the fibre up and keep you full until lunch.",
    disclaimer: "AI guess, not medical advice.",
  },
  posture: {
    issues: [
      { name: "Forward head", severity: "moderate", likely_causes: ["Long hours at a screen", "Weak neck muscles"] },
      { name: "Rounded shoulders", severity: "mild", likely_causes: ["Tight chest", "Weak upper back"] },
      { name: "Anterior pelvic tilt", severity: "marked", likely_causes: ["Sitting for long hours", "Tight hip flexors", "Weak glutes"] },
    ],
    exercises: [
      { name: "Chin tucks", reps_or_time: "3 x 10, hold 3 s", how: "Glide the chin straight back, hold, release." },
      { name: "Band pull-aparts", reps_or_time: "3 x 15", how: "Pull the band apart at shoulder height." },
      { name: "Glute bridge", reps_or_time: "3 x 12", how: "Push through the heels, squeeze at the top." },
    ],
    daily_habit: "Stand up every hour, roll the shoulders back and take three slow breaths.",
    disclaimer: "AI guess, not medical advice.",
  },
  outfit: {
    score: 6,
    fit: { score: 7, note: "The jacket sits well on the shoulders; the trousers are a little long." },
    colour: { score: 6, note: "Navy and grey work; the brown belt pulls the eye down." },
    proportion: { score: 5, note: "The long jacket shortens the legs." },
    footwear: null,
    changes: ["Take the trousers up to a slight break", "Swap the brown belt for black", "Try a jacket that ends at the hip"],
    keep: "Keep the navy jacket. It is the strongest piece here.",
    occasion: "job interview",
    disclaimer: "AI guess, not medical advice.",
  },
};

const SC = (id: string, kind: "physique" | "food" | "posture" | "outfit", at: string, saved: boolean, summary: string) => ({
  id,
  kind,
  created_at: at,
  saved,
  input_text: null as string | null,
  summary,
  result: scanResults[kind] as unknown,
  photos: [] as Array<{ id: string; url: string }>,
});

/** GET /api/coach/scans (newest first). */
export const scans = {
  items: [
    SC("s5", "food", "2026-09-23T08:10:00.000Z", false, "Food scan: Scrambled eggs, Wholegrain toast, Latte, 540 kcal, 28 g protein"),
    SC("s4", "outfit", "2026-09-22T18:40:00.000Z", true, "Outfit scan for job interview: 6/10"),
    SC("s3", "posture", "2026-09-21T07:55:00.000Z", false, "Posture scan: Forward head (moderate), Rounded shoulders (mild), Anterior pelvic tilt (marked)"),
    SC("s2", "physique", "2026-09-20T09:05:00.000Z", true, "Physique scan: 7/10, body fat 14–17%"),
    SC("s1", "physique", "2026-09-06T09:00:00.000Z", false, "Physique scan: 6/10, body fat 15–18%"),
  ],
  next_cursor: null,
};

/** GET /api/coach/voice/prompt (a few of the 60 seeded prompts). */
export const voicePrompts = [
  { key: "story_03", text: "Tell the story of a time you changed your mind about something important.", seconds: 45, category: "story" },
  { key: "introduce_01", text: "Introduce yourself to a new group at a meetup: your name, what you do, and one thing you enjoy.", seconds: 30, category: "introduce" },
  { key: "opinion_04", text: "What is the most overrated piece of advice you have heard? Explain.", seconds: 45, category: "opinion" },
];

/** POST /api/coach/voice (sample answer). */
export const voiceAnswer = {
  session_id: "v1",
  transcript:
    "Um, so, a few years ago I thought running was, like, pointless. Basically I only lifted. Then a friend dragged me to a five k and I actually enjoyed it. Now I run twice a week and I sleep better.",
  result: {
    clarity: 7,
    pace_wpm: 142,
    filler_count: 6,
    fillers: ["um", "so", "like", "basically", "actually"],
    confidence: 6,
    fixes: ["Open with the point: say what changed before the backstory.", "Cut the fillers at the start of sentences.", "End on one clear sentence about what you learned."],
    better_version:
      "A few years ago I thought running was pointless and only lifted. Then a friend took me to a 5k, and I enjoyed it. Now I run twice a week and I sleep better. I learned to try things before I judge them.",
  },
};

/** GET /api/coach/threads, /messages, /suggestions. */
export const chatThread = { id: "t1", title: "I skipped three days. How do I start again?", last_message_at: "2026-09-23T07:40:00.000Z", created_at: "2026-09-23T07:39:00.000Z" };
export const chatMessages = [
  { id: "cm1", role: "user" as const, content: "I skipped three days. How do I start again?", tokens: null, created_at: "2026-09-23T07:39:10.000Z" },
  { id: "cm2", role: "assistant" as const, content: "Start small today. Do the two shortest tasks on your plan and tick them. Tomorrow, add one more.\n\n**Next step:** open Today and pick the two shortest tasks.", tokens: 48, created_at: "2026-09-23T07:39:14.000Z" },
];
export const chatSuggestions = ["Plan my week around exams", "I skipped three days", "Help me sleep earlier", "What should I eat after training", "How do I start a conversation", "Fix my posture at a desk"];
export const chatReply =
  "Pick one fixed time for the task and tie it to something you already do, like right after breakfast. Keep it to five minutes for the first week. Tick it on Today each time.\n\n**Next step:** set the time now.";

/** POST /api/coach/recipes (sample answer) and GET /api/coach/recipes?saved=1. */
export const recipesAnswer = {
  recipe_id: "r-new",
  result: {
    recipes: [
      {
        name: "Lemon garlic chicken and rice",
        minutes: 25,
        ingredients: ["200 g chicken breast", "150 g cooked rice", "150 g broccoli", "2 cloves garlic", "1 lemon"],
        steps: ["Brown the chicken in a hot pan, 6 minutes.", "Add broccoli and garlic, 3 minutes.", "Stir in the rice, lemon juice and zest, 2 minutes."],
        protein_g: 42,
        carbs_g: 48,
        fat_g: 9,
        calories: 441,
      },
      {
        name: "Chicken and broccoli bake",
        minutes: 40,
        ingredients: ["200 g chicken breast", "200 g broccoli", "100 g rice", "1 lemon", "1 tsp olive oil"],
        steps: ["Heat the oven to 200 C.", "Toss everything in a dish with the oil and lemon.", "Bake for 30 minutes, covered for the first 20."],
        protein_g: 44,
        carbs_g: 52,
        fat_g: 11,
        calories: 478,
      },
      {
        name: "Garlic chicken rice bowl",
        minutes: 20,
        ingredients: ["150 g chicken breast", "120 g cooked rice", "1 cup broccoli", "1 clove garlic"],
        steps: ["Cook the chicken with garlic, 8 minutes.", "Steam the broccoli, 4 minutes.", "Serve over the rice."],
        protein_g: 36,
        carbs_g: 44,
        fat_g: 8,
        calories: 392,
      },
    ],
  },
  ingredients_seen: [] as string[],
};
export const savedRecipes = {
  items: [
    { id: "r2", ingredients: "eggs, spinach, feta, bread", goal: "maintain", saved: true, created_at: "2026-09-20T12:00:00.000Z", result: { recipes: [
      { name: "Spinach and feta omelette", minutes: 10, ingredients: ["3 eggs", "1 cup spinach", "30 g feta"], steps: ["Whisk the eggs.", "Wilt the spinach, add eggs and feta.", "Fold and serve."], protein_g: 26, carbs_g: 4, fat_g: 22, calories: 318 },
      { name: "Egg and spinach toast", minutes: 8, ingredients: ["2 eggs", "2 slices bread", "1 cup spinach"], steps: ["Toast the bread.", "Scramble the eggs with spinach.", "Pile on the toast."], protein_g: 20, carbs_g: 30, fat_g: 12, calories: 308 },
      { name: "Baked feta eggs", minutes: 20, ingredients: ["3 eggs", "40 g feta", "1 cup spinach"], steps: ["Heat the oven to 190 C.", "Layer spinach, crack the eggs, add feta.", "Bake 12 minutes."], protein_g: 27, carbs_g: 5, fat_g: 24, calories: 340 },
    ] } },
    { id: "r1", ingredients: "oats, banana, peanut butter, milk", goal: "bulk", saved: true, created_at: "2026-09-12T08:00:00.000Z", result: { recipes: [
      { name: "Peanut butter banana oats", minutes: 8, ingredients: ["80 g oats", "1 banana", "2 tbsp peanut butter", "250 ml milk"], steps: ["Cook the oats in the milk.", "Slice the banana on top.", "Stir in the peanut butter."], protein_g: 24, carbs_g: 92, fat_g: 22, calories: 650 },
      { name: "Overnight banana oats", minutes: 5, ingredients: ["80 g oats", "1 banana", "250 ml milk"], steps: ["Mix everything in a jar.", "Leave overnight in the fridge.", "Eat cold."], protein_g: 18, carbs_g: 88, fat_g: 10, calories: 520 },
      { name: "Oat and peanut shake", minutes: 5, ingredients: ["50 g oats", "1 banana", "1 tbsp peanut butter", "300 ml milk"], steps: ["Blend everything for a minute.", "Add ice if you like.", "Drink."], protein_g: 22, carbs_g: 70, fat_g: 16, calories: 510 },
    ] } },
  ],
  next_cursor: null,
};

/** GET /api/stats/overview: 12 weeks, 30 days. */
export const statsOverview = (() => {
  const weeks = workoutStats.weeks;
  const pcts = [62, 70, 55, 74, 80, 78, 86, 72, 40, 68, 81, 45];
  const xp = samples.xpWeeks;
  const counts = [3, 3, 0, 3, 3, 3, 4, 3, 1, 3, 4, 3];
  const days: Array<{ date: string; calories: number }> = [];
  const end = Date.UTC(2026, 8, 23);
  for (let i = 29; i >= 0; i--) {
    const date = new Date(end - i * 86_400_000).toISOString().slice(0, 10);
    days.push({ date, calories: i % 4 === 3 ? 0 : 1600 + ((i * 137) % 700) });
  }
  return {
    today: "2026-09-23",
    weeks,
    confidence: weeks.map((w, i) => ({ week_start: w, score: samples.scoreWeeks[i]!, bars: i === 11 ? { fitness: 78, mindset: 70, social: 64, looks: 59 } : null })),
    completion_pct: weeks.map((w, i) => ({ week_start: w, pct: pcts[i]!, done: Math.round(pcts[i]! * 0.35), tasks: 35 })),
    xp_per_week: weeks.map((w, i) => ({ week_start: w, xp: xp[i]! })),
    workouts_per_week: weeks.map((w, i) => ({ week_start: w, count: counts[i]! })),
    calories_per_day: days,
    scans: scans.items.map((s) => ({
      id: s.id,
      kind: s.kind,
      created_at: s.created_at,
      score: s.kind === "physique" ? scanResults.physique.overall : s.kind === "outfit" ? scanResults.outfit.score : null,
      calories: s.kind === "food" ? scanResults.food.calories : null,
      summary: s.summary,
      saved: s.saved,
    })),
  };
})();

// ---------------------------------------------------------------------------
// Phase F: You, Friends, Challenges, Settings, Admin. Shapes follow app/API.md.

/** GET /api/auth/me (profile included) for the sample user, Sam. */
export const me = {
  user: { id: "u-sam", email: "sam@example.com", username: "sam_4821", age_confirmed: true, age_band: "18_plus", is_admin: true, created_at: "2026-09-01T07:00:00.000Z" },
  profile: {
    name: "Sam",
    username: "sam_4821",
    avatar_key: null as string | null,
    avatar_url: null as string | null,
    goals: ["social", "fitness"],
    units: "metric" as "metric" | "imperial",
    height_cm: 180,
    weight_kg: 78.2,
    timezone: "Europe/London",
    notify_morning: "07:30",
    notify_evening: "20:00",
    muted: false,
    notify_streak_risk: true,
    notify_plan_ready: true,
    confidence_score: 71,
    current_program_id: "foundation-fitness",
    program_started_on: "2026-09-01",
    minutes_per_day: 30,
    updated_at: "2026-09-23T07:00:00.000Z",
  },
  onboarding: { has_answers: true, has_score: true },
};

/** GET /api/invite. */
export const invite = { code: "SAM4821K", link: `${typeof location === "undefined" ? "" : location.origin}/?invite=SAM4821K`, uses: 3, max_uses: 10 };

/** GET /api/friends. */
export const friends = {
  friends: [
    { id: "u-priya", username: "priya_2210", rank_name: "Gold", xp_week: 1420, since: "2026-09-03T12:00:00.000Z" },
    { id: "u-leo", username: "leo_0907", rank_name: "Silver", xp_week: 980, since: "2026-09-05T18:00:00.000Z" },
    { id: "u-maya", username: "maya_5531", rank_name: "Bronze", xp_week: 610, since: "2026-09-12T09:30:00.000Z" },
  ],
  pending_in: [{ id: "u-theo", username: "theo_1204", requested_at: "2026-09-23T06:40:00.000Z" }],
  pending_out: [{ id: "u-nora", username: "nora_3380", requested_at: "2026-09-22T19:10:00.000Z" }],
  blocked: [] as Array<{ id: string; username: string | null }>,
};

/** GET /api/leaderboard/friends: me and my friends by this week's XP. */
export const friendsBoard = {
  week_start: "2026-09-21",
  items: [
    { position: 1, id: "u-priya", username: "priya_2210", me: false, xp_week: 1420, rank_name: "Gold" },
    { position: 2, id: "u-sam", username: "sam_4821", me: true, xp_week: 1140, rank_name: "Silver" },
    { position: 3, id: "u-leo", username: "leo_0907", me: false, xp_week: 980, rank_name: "Silver" },
    { position: 4, id: "u-maya", username: "maya_5531", me: false, xp_week: 610, rank_name: "Bronze" },
  ],
};

/** GET /api/leaderboard/global: top 100 by all-time XP, username, rank and XP only. */
export const globalBoard = {
  items: [
    ["theo_1204", "Elite", 9120],
    ["ava_0412", "Pro", 6480],
    ["priya_2210", "Gold", 4210],
    ["ben_7713", "Gold", 3390],
    ["sam_4821", "Silver", 2340],
    ["leo_0907", "Silver", 1980],
    ["zoe_2045", "Bronze", 1230],
    ["maya_5531", "Bronze", 890],
    ["omar_6120", "Rookie", 420],
    ["nora_3380", "Rookie", 160],
  ].map(([username, rank_name, xp]) => ({ username: username as string, rank_name: rank_name as string, xp: xp as number })),
};

const CH = (id: string, quest_key: string, title: string, target: number, status: string, direction: "sent" | "received", mine: number, theirs: number, who: [string, string], winner: "me" | "opponent" | "tie" | null = null, week_start = "2026-09-21") => ({
  id,
  quest_key,
  title,
  metric: quest_key.split("_")[0]!,
  target,
  week_start,
  status,
  direction,
  me: { progress: mine },
  opponent: { id: who[0], username: who[1], progress: theirs },
  winner,
  xp_awarded: winner === "me" ? 100 : 0,
  settled_at: status === "done" ? "2026-09-21T14:00:00.000Z" : null,
  created_at: "2026-09-21T09:00:00.000Z",
});

/** GET /api/challenges. */
export const challenges = {
  active: [
    CH("c1", "tasks_20", "20 tasks done", 20, "active", "sent", 14, 11, ["u-priya", "priya_2210"]),
    CH("c2", "workouts_2", "2 workouts", 2, "active", "received", 1, 2, ["u-leo", "leo_0907"]),
  ],
  pending: [
    CH("c3", "conversations_5", "Start 5 conversations", 5, "pending", "received", 0, 0, ["u-maya", "maya_5531"]),
    CH("c4", "scans_1", "1 coach scan", 1, "pending", "sent", 0, 0, ["u-leo", "leo_0907"]),
  ],
  history: [
    CH("c5", "tasks_10", "10 tasks done", 10, "done", "sent", 12, 9, ["u-priya", "priya_2210"], "me", "2026-09-14"),
    CH("c6", "workouts_3", "3 workouts", 3, "done", "received", 2, 3, ["u-maya", "maya_5531"], "opponent", "2026-09-14"),
  ],
};

/** GET /api/push/vapid-public-key (a sample key; sample mode never subscribes). */
export const vapidKey = "BPsample0000000000000000000000000000000000000000000000000000000000000000000000000000000000";

/** GET /api/admin/overview. */
export const adminOverview = {
  users: 42,
  users_total: 42,
  signups_7d: 9,
  new_week: 9,
  active_today: 17,
  active_week: 31,
  scans_today: 23,
  chat_today: 64,
  model_calls_24h: { ok: 211, failed: 3, p50_ms: 4250 },
  text_model: "online",
  vision_model: "online",
  storage: { photos_mb: 12.4, photos_count: 57, users_with_photos: 14, budget_mb: 400 },
};

/** GET /api/admin/invites: admin-made codes first, then users' own. */
export const adminInvites = {
  items: [
    { id: "i1", code: "FRIENDS-20", owner_user_id: null, owner_username: null, uses: 7, max_uses: 20, expires_at: null, disabled: 0, created_at: "2026-09-20T10:00:00.000Z" },
    { id: "i2", code: "SPRING-5", owner_user_id: null, owner_username: null, uses: 5, max_uses: 5, expires_at: "2026-10-01T00:00:00.000Z", disabled: 0, created_at: "2026-09-18T10:00:00.000Z" },
    { id: "i3", code: "SAM4821K", owner_user_id: "u-sam", owner_username: "sam_4821", uses: 3, max_uses: 10, expires_at: null, disabled: 0, created_at: "2026-09-01T07:00:00.000Z" },
    { id: "i4", code: "PRIYA22Q", owner_user_id: "u-priya", owner_username: "priya_2210", uses: 1, max_uses: 10, expires_at: null, disabled: 0, created_at: "2026-09-03T12:00:00.000Z" },
  ],
};

/** GET /api/admin/users: newest first, with the 7-day counts (8.37). */
export const adminUsers = {
  items: [
    ["u-nora", "nora@example.com", "nora_3380", "2026-09-22T19:00:00.000Z", "2026-09-23T07:10:00.000Z", 160, "Rookie", [6, 1, 2, 1]],
    ["u-theo", "theo@example.com", "theo_1204", "2026-09-21T08:00:00.000Z", "2026-09-23T06:40:00.000Z", 9120, "Elite", [18, 4, 3, 6]],
    ["u-maya", "maya@example.com", "maya_5531", "2026-09-12T09:00:00.000Z", "2026-09-22T21:00:00.000Z", 890, "Bronze", [0, 0, 1, 0]],
    ["u-leo", "leo@example.com", "leo_0907", "2026-09-05T18:00:00.000Z", "2026-09-23T06:55:00.000Z", 1980, "Silver", [11, 3, 0, 2]],
    ["u-priya", "priya@example.com", "priya_2210", "2026-09-03T12:00:00.000Z", "2026-09-23T07:20:00.000Z", 4210, "Gold", [21, 5, 4, 7]],
    ["u-sam", "sam@example.com", "sam_4821", "2026-09-01T07:00:00.000Z", "2026-09-23T07:30:00.000Z", 2340, "Silver", [14, 3, 2, 5]],
  ].map(([id, email, username, created_at, last_seen_at, xp, rank_name, n]) => ({
    id: id as string,
    email: email as string,
    username: username as string,
    created_at: created_at as string,
    last_seen_at: last_seen_at as string,
    last_active: last_seen_at as string,
    is_admin: id === "u-sam",
    xp: xp as number,
    rank_name: rank_name as string,
    tasks_7d: (n as number[])[0]!,
    workouts_7d: (n as number[])[1]!,
    scans_7d: (n as number[])[2]!,
    focus_7d: (n as number[])[3]!,
  })),
  next_cursor: null as string | null,
};
