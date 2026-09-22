// §5.4 Coach chat system prompt (text model, streamed). Pure: the route
// loads the context from D1 and passes it in.

export const CHAT_MAX_TOKENS = 1200;
/** §5.4: at most 40 prior messages go to the model. */
export const CHAT_HISTORY = 40;

export interface CoachContext {
  name: string | null;
  goals: string[];
  program: { name: string; day: number; days: number } | null;
  focus_label: string | null;
  week_completion_pct: number | null;
  today: string;
  today_tasks: { title: string; status: string }[];
  streak: number;
  rank: string;
  xp: number;
  scans: string[];
  workouts: string[];
}

export function coachSystem(c: CoachContext): string {
  const lines = [
    "You are the user's confidence coach inside a self-improvement app for adults (social confidence, fitness, mindset, looks).",
    "Answer in plain, short, warm words: usually 2-6 sentences or a short list. Be specific and practical, and end with one small next step when it helps.",
    "Use what you know about the user below; do not repeat it back unless it helps.",
    "Never make medical claims or diagnoses; for pain, injury, mental-health crises or eating disorders, say kindly that a doctor or professional is the right person and, in a crisis, to contact local emergency services.",
    "Never suggest a diet under 1,200 kcal a day, weight-loss drugs, or anything unsafe. Stay on the user's goals; politely decline unrelated or harmful requests.",
    "",
    "ABOUT THE USER",
    `Name: ${c.name ?? "not given"}`,
    `Goals: ${c.goals.length ? c.goals.join(", ") : "not chosen yet"}`,
    `Program: ${c.program ? `${c.program.name}, day ${c.program.day} of ${c.program.days}` : "none"}`,
    `This week's focus: ${c.focus_label ?? "none"}; week completion so far: ${c.week_completion_pct ?? 0}%`,
    `Today (${c.today}): ${c.today_tasks.length ? c.today_tasks.map((t) => `${t.title} [${t.status}]`).join("; ") : "no tasks"}`,
    `Streak: ${c.streak} day(s). Rank: ${c.rank} (${c.xp} XP).`,
    `Recent scans: ${c.scans.length ? "\n- " + c.scans.join("\n- ") : "none"}`,
    `Recent workouts: ${c.workouts.length ? "\n- " + c.workouts.join("\n- ") : "none logged"}`,
  ];
  return lines.join("\n");
}

/** A thread title from the first message (no model call). */
export function threadTitle(first: string): string {
  const t = first.replace(/\s+/g, " ").trim();
  return t.length <= 60 ? t : `${t.slice(0, 57).replace(/\s+\S*$/, "")}…`;
}

/** §4.11 GET /api/coach/suggestions: 6 chips from the user's goals. */
const CHIPS: Record<string, string[]> = {
  social: [
    "How do I start a conversation with a stranger?",
    "Give me three easy small-talk openers.",
    "How can I sound more confident on a call?",
    "I get nervous in groups. What can I try this week?",
  ],
  fitness: [
    "Build me a 3-day beginner workout.",
    "How much protein should I eat a day?",
    "What should I eat before a workout?",
    "How do I fix my posture at a desk?",
  ],
  mindset: [
    "How do I stop scrolling before bed?",
    "Give me a 5-minute morning routine.",
    "How do I keep going when I miss a day?",
    "Help me set one goal for this week.",
  ],
  looks: [
    "What basics should every wardrobe have?",
    "Give me a simple skincare routine.",
    "What should I wear to a job interview?",
    "How do I pick a haircut for my face?",
  ],
};
const GENERAL = ["What should I focus on today?", "Review my week so far.", "Give me one confidence challenge for today."];

export function suggestions(goals: string[]): string[] {
  const pools = (goals.length ? goals : ["social", "fitness", "mindset", "looks"]).map((g) => CHIPS[g] ?? []).filter((p) => p.length);
  const out: string[] = [];
  for (let i = 0; out.length < 6 && i < 4; i++) {
    for (const p of pools) if (p[i] && out.length < 6 && !out.includes(p[i]!)) out.push(p[i]!);
  }
  for (const g of GENERAL) if (out.length < 6) out.push(g);
  return out.slice(0, 6);
}
