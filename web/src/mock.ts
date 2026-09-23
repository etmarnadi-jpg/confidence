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
