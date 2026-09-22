// §5.2 Weekly plan prompt (text model, gpt-oss-20b).
import { z } from "zod";
import { KINDS, SLOTS, type LibraryTask, type ModelPlan } from "../lib/plan-shape.ts";
import { isoWeekday } from "../lib/dates.ts";

export const PLAN_MAX_TOKENS = 4000;

export const PLAN_SYSTEM = `You are a confidence coach. You write one-week plans of small daily tasks for a young adult who wants to feel and look more confident.

Rules:
- Exactly one entry per day of the "week" list, in that order. Each day has morning, afternoon and evening tasks.
- 3 to 6 tasks a day in total, and the day's minutes must fit within minutes_per_day.
- Prefer tasks from the library: use {"task_key": "<key>"} with a key from the library list.
- At most 2 new tasks a day that are not in the library. A new task is {"title", "one_line", "why", "minutes", "xp" (10-50), "icon" (a short icon name), "kind"}.
- Every evening includes {"task_key": "evening_review"}.
- Mix the user's goals across the week; weight the focus goal most. Follow the program's tasks for each day when a program is given.
- Put a task in the slot it suits (the library shows each task's usual slot).
- If last week had skipped tasks, make those days lighter or swap in easier versions.
- The user's custom tasks are already in the plan: do not repeat them, and leave time for them.
- focus_label is 2-3 words, like "Social Confidence". focus_pct is how much of the week serves that focus, 0-100.
- No medical claims. Output only the JSON object.`;

export interface PlanContext {
  dates: string[];
  goals: string[];
  minutes_per_day: number;
  quiz: Record<string, unknown>;
  program: { name: string; days: { date: string; day: number; task_keys: string[] }[] } | null;
  last_week: { completion_pct: number | null; skipped: string[] };
  note: string | null;
  custom_tasks: { title: string; slot: string; minutes: number; dates: string[] }[];
  library: LibraryTask[];
}

const WEEKDAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function planUserMessage(ctx: PlanContext): string {
  const lib: Record<string, string[]> = {};
  for (const t of ctx.library) (lib[t.goal] ??= []).push(`${t.key}: ${t.title} (${t.minutes} min, ${t.slot})`);
  const input = {
    week: ctx.dates.map((d) => `${WEEKDAY[isoWeekday(d) - 1]} ${d}`),
    goals: ctx.goals,
    minutes_per_day: ctx.minutes_per_day,
    about_the_user: ctx.quiz,
    program: ctx.program,
    last_week: ctx.last_week,
    what_happened_this_week: ctx.note,
    custom_tasks_already_in_plan: ctx.custom_tasks,
  };
  const what = ctx.dates.length === 7 ? "Write this week's plan." : `Write the plan for these ${ctx.dates.length} days of this week (the other days are written separately).`;
  return `${what}\n\nINPUT\n${JSON.stringify(input)}\n\nLIBRARY (key: title (minutes, usual slot)), grouped by goal\n${Object.entries(lib)
    .map(([g, rows]) => `${g}:\n${rows.join("\n")}`)
    .join("\n\n")}`;
}

/**
 * The week is written in two calls at once (days 1-4 and 5-7), each with the whole
 * context. Measured 22 Sep 2026 on the shared 20b (~18 tokens/s): one call for 7 days
 * took 31-50 s (560-970 tokens), too close to the 60 s timeout when the server is busy.
 */
export const PLAN_PARTS: [number, number][] = [
  [0, 4],
  [4, 7],
];

/** The json_schema for response_format. Keys are an enum, so the grammar can only emit real library keys. */
export function planJsonSchema(keys: string[], days = 7): Record<string, unknown> {
  const item = {
    anyOf: [
      { type: "object", properties: { task_key: { type: "string", enum: keys } }, required: ["task_key"], additionalProperties: false },
      {
        type: "object",
        properties: {
          title: { type: "string" },
          one_line: { type: "string" },
          why: { type: "string" },
          minutes: { type: "integer" },
          xp: { type: "integer" },
          icon: { type: "string" },
          kind: { type: "string", enum: [...KINDS] },
        },
        required: ["title", "one_line", "why", "minutes", "xp", "icon", "kind"],
        additionalProperties: false,
      },
    ],
  };
  const slot = { type: "array", items: item, minItems: 1, maxItems: 2 };
  return {
    type: "object",
    properties: {
      focus_label: { type: "string" },
      focus_pct: { type: "integer" },
      days: {
        type: "array",
        minItems: days,
        maxItems: days,
        items: {
          type: "object",
          properties: {
            date: { type: "string" },
            slots: {
              type: "object",
              properties: Object.fromEntries(SLOTS.map((s) => [s, slot])),
              required: [...SLOTS],
              additionalProperties: false,
            },
          },
          required: ["date", "slots"],
          additionalProperties: false,
        },
      },
    },
    required: ["focus_label", "focus_pct", "days"],
    additionalProperties: false,
  };
}

const zItem = z.union([
  z.object({ task_key: z.string().min(1).max(64) }).strict(),
  z
    .object({
      title: z.string().min(1).max(200),
      one_line: z.string().max(400),
      why: z.string().max(600),
      minutes: z.number().int(),
      xp: z.number().int(),
      icon: z.string().max(64),
      kind: z.enum(KINDS),
    })
    .strict(),
]);
const zSlot = z.array(zItem).max(4);
export const zModelPlan = (days = 7) =>
  z.object({
    focus_label: z.string().min(1).max(80),
    focus_pct: z.number(),
    days: z
      .array(z.object({ date: z.string().max(20), slots: z.object({ morning: zSlot, afternoon: zSlot, evening: zSlot }) }))
      .length(days),
  });

export function validatePlan(v: unknown, days = 7): ModelPlan | null {
  const r = zModelPlan(days).safeParse(v);
  return r.success ? (r.data as ModelPlan) : null;
}

/** Joins the parts' answers into one 7-day plan (label from the first part, focus % averaged). */
export function mergePlanParts(parts: ModelPlan[]): ModelPlan {
  return {
    focus_label: parts[0]!.focus_label,
    focus_pct: Math.round(parts.reduce((s, p) => s + p.focus_pct, 0) / parts.length),
    days: parts.flatMap((p) => p.days),
  };
}
