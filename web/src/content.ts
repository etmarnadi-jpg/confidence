// Content the LIVE site shows that is not API data: the home page's sample tiles,
// taken from the look file (CONFIDENCE-OFFICIAL-LOOK-1). src/mock.ts (sample data for
// the app screens) is left out of the live build (8.34); this file is not.

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const marketing = {
  /** The hero's label: today's date (browser clock) and the look file's program day (BH-38, MW-4). */
  dateLine: (now: Date = new Date()): string => `${DOW[now.getDay()]} ${now.getDate()} ${MON[now.getMonth()]} · Day 23 of 66`,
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
