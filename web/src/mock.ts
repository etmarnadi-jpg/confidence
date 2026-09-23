// Sample data (design spec §12). Every number and row the screens show without
// the API, taken from the look file first, then made up in the same style.
// Screens never import this directly: they go through src/data/<screen>.ts,
// which reads it when `?mock=1` is on.

export const marketing = {
  dateLine: "Wed 23 Sep · Day 23 of 66",
  score: 71,
  delta: 4,
  bars: { fitness: 78, mindset: 70, social: 64, looks: 59 },
  facts: [
    { value: "120", caption: "daily tasks" },
    { value: "66", caption: "day programs" },
    { value: "7", caption: "coach tools" },
    { value: "$0", caption: "no card, no trial" },
  ],
  today: [
    {
      slot: "Morning",
      tasks: [
        { title: "Wake at the same time", min: 1, xp: 15, done: true },
        { title: "Make your bed", min: 2, xp: 10, done: true },
        { title: "Protein breakfast", min: 10, xp: 15, done: true },
      ],
    },
    {
      slot: "Afternoon",
      tasks: [
        { title: "Casual conversation", min: 10, xp: 30, done: true },
        { title: "Firm greeting", min: 5, xp: 15, done: false },
        { title: "Self-talk check", min: 5, xp: 15, done: false },
      ],
    },
    {
      slot: "Evening",
      tasks: [
        { title: "Core circuit", min: 10, xp: 25, done: false },
        { title: "4-7-8 breathing", min: 3, xp: 15, done: false },
        { title: "Plan tomorrow's outfit", min: 5, xp: 15, done: false },
      ],
    },
  ],
  summary: { left: "4 of 9 done", right: "70 / 155 XP · 45%" },
  week: { values: [100, 86, 45, null, null, null, null] as Array<number | null>, labels: ["M", "T", "W", "T", "F", "S", "S"], today: 2, aria: "Completion by day: Monday 100 percent, Tuesday 86, Wednesday 45 so far" },
  weekKv: [
    { label: "Streak", value: "23 days" },
    { label: "XP this week", value: "1,140" },
    { label: "Workouts", value: "3 of 4" },
    { label: "Focus kept", value: "2h 50m" },
  ],
  ranks: [
    { lvl: "01", name: "Rookie", xp: "0", motto: "First steps" },
    { lvl: "02", name: "Bronze", xp: "500", motto: "Showing up" },
    { lvl: "03", name: "Silver", xp: "1,500", motto: "Habits daily", you: true },
    { lvl: "04", name: "Gold", xp: "3,000", motto: "Weeks of work" },
    { lvl: "05", name: "Pro", xp: "5,000", motto: "Discipline over mood" },
    { lvl: "06", name: "Elite", xp: "8,000", motto: "Months strong" },
    { lvl: "07", name: "Prime", xp: "12,000", motto: "Built, not born" },
    { lvl: "08", name: "Titan", xp: "15,000", motto: "Half-year consistency" },
    { lvl: "09", name: "Legendary", xp: "25,000", motto: "Nine months unbroken" },
    { lvl: "10", name: "Mythic", xp: "52,000", motto: "One-year consistency" },
  ],
  xpLine: { rank: "Silver", xp: "2,340 XP", pct: 56, next: "660 to Gold" },
};

export const legal = {
  terms: {
    title: "Terms of use",
    updated: "2026-09-22",
    markdown:
      "# Terms of use\n\n**Updated 2026-09-22.**\n\n1. **You must be 18 or older.** You confirm this when you sign up. The app is closed until you do.\n2. **It is free.** There are no payments, subscriptions or ads.\n3. **The coach is an AI guess.** Scan scores, body-fat ranges, calories, posture notes, outfit\n   scores, speaking feedback, recipes and chat answers come from small AI models. They can be\n   wrong. They are not medical, nutritional or psychological advice.\n4. **Photos.** Only send photos of yourself, your food, your clothes or your ingredients.\n5. **Be kind.** Friend requests, challenges and usernames must not be used to harass anyone.\n",
  },
  privacy: {
    title: "Privacy",
    updated: "2026-09-22",
    markdown:
      "# Privacy\n\n**Updated 2026-09-22.**\n\n## What is stored\n- Your email, username, the time you confirmed you are 18+, your time zone and your profile.\n- Your quiz answers, plans, tasks, journal entries, XP, streaks, badges and quests.\n\n## Photos\n- A scan photo is **never stored** unless you ask for it.\n- Progress photos and your avatar are stored because saving them is the point of those actions.\n",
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
  inviteOnly: true,
  steps: [
    {"step": 1, "key": "age_18", "type": "boolean", "question": "Are you 18 or older?", "required": true},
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
  age_18: true,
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
  focus_label: "Foundation",
  focus_pct: 70,
  completion_pct: 44,
  week: [
    { date: "2026-09-21", done_pct: 100 },
    { date: "2026-09-22", done_pct: 86 },
    { date: "2026-09-23", done_pct: 44 },
    { date: "2026-09-24", done_pct: 0 },
    { date: "2026-09-25", done_pct: 0 },
    { date: "2026-09-26", done_pct: 0 },
    { date: "2026-09-27", done_pct: 0 },
  ],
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
      T("e2", "evening", 1, "4-7-8 breathing", 3, 15, false, "Long out-breaths slow the heart and help you sleep."),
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
  ["Elite", 8000, "Months strong"],
  ["Prime", 12000, "Built, not born"],
  ["Titan", 15000, "Half-year consistency"],
  ["Legendary", 25000, "Nine months unbroken"],
  ["Mythic", 52000, "One-year consistency"],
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
