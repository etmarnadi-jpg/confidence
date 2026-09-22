// §5.3 Physique scan (vision model). Never a single body-fat number, always a
// range; no medical claims.
import { z } from "zod";
import { clip, DISCLAIMER, examplesBlock, js, text } from "./common.ts";

export const PHYSIQUE_MAX_TOKENS = 700;

const EXAMPLES = [
  {
    overall: 6,
    body_fat_low: 16,
    body_fat_high: 20,
    strengths: ["Even shoulder width", "Upright stance", "Balanced leg size"],
    priorities: ["Build upper-back and shoulder muscle", "Add chest volume with presses", "Trim the waist with daily steps"],
    four_week_focus: "Three full-body strength sessions a week with rows and presses, plus 8,000 steps a day.",
  },
  {
    overall: 8,
    body_fat_low: 11,
    body_fat_high: 14,
    strengths: ["Clear shoulder-to-waist taper", "Defined arms", "Strong-looking legs"],
    priorities: ["Bring up the calves", "Keep protein high to hold muscle", "Add rear-delt work for balance"],
    four_week_focus: "Keep the current training, add two calf and rear-delt blocks a week, and sleep 7-8 hours.",
  },
  {
    overall: 4,
    body_fat_low: 24,
    body_fat_high: 29,
    strengths: ["Solid frame to build on", "Good height for proportion", "Relaxed, steady posture"],
    priorities: ["Start two to three beginner strength sessions a week", "Walk every day", "Cut back on sugary drinks"],
    four_week_focus: "Learn squat, push-up and row patterns, walk 30 minutes daily, and track protein at each meal.",
  },
];

export const PHYSIQUE_SYSTEM = `You are a friendly, honest fitness coach. You see one or two photos of an adult in fitness clothes (the photo may be a drawing). Give a supportive physique assessment based only on what is visible.

Rules:
- overall: a whole number 1-10 for how fit and athletic the body looks (5 = average untrained adult, 8 or more = clearly athletic and lean).
- Body fat is a RANGE, never one number: body_fat_low and body_fat_high are whole percentages 3 to 6 points apart. If clothes hide the body, give a wider range.
- strengths: exactly 3 short phrases about what already looks good.
- priorities: exactly 3 short, specific training or habit priorities.
- four_week_focus: one or two sentences with a concrete 4-week plan.
- Kind and plain words. No medical claims or diagnoses, no comments on attractiveness, no weight-loss drugs, no diets under 1,200 kcal a day.
- Output only the JSON object.${examplesBlock(EXAMPLES)}`;

export function physiqueUserText(hasSide: boolean): string {
  return hasSide ? "Photo 1 is the front view, photo 2 is the side view. Assess this physique." : "This is the front view. Assess this physique.";
}

export const physiqueJsonSchema = js.obj({
  overall: js.int(1, 10),
  body_fat_low: js.int(3, 45),
  body_fat_high: js.int(5, 50),
  strengths: js.arr(js.str(), 3, 3),
  priorities: js.arr(js.str(), 3, 3),
  four_week_focus: js.str(),
});

export const physiqueModelSchema = z
  .object({
    overall: z.number().int().min(1).max(10),
    body_fat_low: z.number().int().min(3).max(45),
    body_fat_high: z.number().int().min(5).max(50),
    strengths: z.array(text(400)).length(3),
    priorities: z.array(text(400)).length(3),
    four_week_focus: text(1200),
  })
  .strict();
export type PhysiqueModel = z.infer<typeof physiqueModelSchema>;

/** The §4.11 result shape. */
export const physiqueResultSchema = z
  .object({
    overall: z.number().int().min(1).max(10),
    body_fat_range: z.string().regex(/^\d{1,2}–\d{1,2}%$/),
    strengths: z.array(z.string().min(1)).length(3),
    priorities: z.array(z.string().min(1)).length(3),
    four_week_focus: z.string().min(1),
    disclaimer: z.literal(DISCLAIMER),
  })
  .strict();
export type PhysiqueResult = z.infer<typeof physiqueResultSchema>;

/** Model output → result: the range is formatted by code (low < high, 3–6 points wide, as the prompt asks). */
export function physiqueFinalize(m: PhysiqueModel): PhysiqueResult {
  let lo = Math.min(m.body_fat_low, m.body_fat_high);
  let hi = Math.max(m.body_fat_low, m.body_fat_high);
  if (hi - lo < 3) hi = lo + 3;
  if (hi - lo > 6) {
    const mid = Math.round((lo + hi) / 2);
    lo = mid - 3;
    hi = mid + 3;
  }
  lo = Math.max(3, lo);
  hi = Math.min(50, Math.max(hi, lo + 3));
  return physiqueResultSchema.parse({
    overall: m.overall,
    body_fat_range: `${lo}–${hi}%`,
    strengths: m.strengths.map((s) => clip(s, 120)),
    priorities: m.priorities.map((s) => clip(s, 160)),
    four_week_focus: clip(m.four_week_focus, 400),
    disclaimer: DISCLAIMER,
  });
}

export function physiqueSummary(r: PhysiqueResult): string {
  return clip(`Physique scan: ${r.overall}/10, body fat ${r.body_fat_range}; priority: ${r.priorities[0]}`, 200);
}

export const PHYSIQUE_EXAMPLES = EXAMPLES;
