// §5.3 Posture scan (vision model). Only what is visible from the side.
import { z } from "zod";
import { clip, DISCLAIMER, examplesBlock, js, text } from "./common.ts";

export const POSTURE_MAX_TOKENS = 900;
export const SEVERITY = ["mild", "moderate", "marked"] as const;

const EXAMPLES = [
  {
    issues: [
      { name: "Forward head", severity: "moderate", likely_causes: ["Long hours looking down at a phone", "Weak deep neck muscles"] },
      { name: "Rounded shoulders", severity: "mild", likely_causes: ["Tight chest", "Weak upper back"] },
    ],
    exercises: [
      { name: "Chin tucks", reps_or_time: "3 x 10, hold 3 s", how: "Stand tall, glide your chin straight back without tilting, hold, release." },
      { name: "Band pull-aparts", reps_or_time: "3 x 15", how: "Hold a band at shoulder height, pull it apart by squeezing your shoulder blades." },
      { name: "Doorway chest stretch", reps_or_time: "3 x 30 s", how: "Forearms on a door frame, step through until you feel the chest stretch." },
    ],
    daily_habit: "Raise your phone to eye level instead of dropping your head to it.",
  },
  {
    issues: [{ name: "Anterior pelvic tilt", severity: "moderate", likely_causes: ["Tight hip flexors from sitting", "Weak glutes and core"] }],
    exercises: [
      { name: "Glute bridge", reps_or_time: "3 x 12", how: "Lie on your back, knees bent, push through your heels and squeeze your glutes at the top." },
      { name: "Half-kneeling hip flexor stretch", reps_or_time: "2 x 30 s each side", how: "Kneel on one knee, tuck your pelvis under and lean gently forward." },
      { name: "Dead bug", reps_or_time: "3 x 8 each side", how: "On your back, lower the opposite arm and leg slowly while your lower back stays flat." },
    ],
    daily_habit: "Stand up and walk for two minutes every half hour of sitting.",
  },
  {
    issues: [],
    exercises: [
      { name: "Wall angels", reps_or_time: "2 x 10", how: "Back against a wall, slide your arms up and down keeping them in contact with the wall." },
      { name: "Plank", reps_or_time: "3 x 30 s", how: "Forearms and toes, body in a straight line, breathe steadily." },
      { name: "Face pulls", reps_or_time: "3 x 12", how: "Pull a cable or band towards your face with elbows high." },
    ],
    daily_habit: "Keep it up: a quick posture check each time you walk through a doorway.",
  },
];

export const POSTURE_SYSTEM = `You are a friendly posture coach. You see a side-on photo of a standing adult (the photo may be a drawing).

Rules:
- Judge only what is visible from the side: head position over the shoulders, upper-back rounding, shoulder position, lower-back curve and pelvic tilt, knee position.
- issues: 0 to 4 items. Each has a plain name, a severity ("mild", "moderate" or "marked") and 1 to 3 likely everyday causes. If the posture looks good, issues can be empty.
- exercises: exactly 3 corrective exercises, each with a name, reps_or_time (like "3 x 10" or "2 x 30 s") and one sentence on how to do it.
- daily_habit: one short habit for every day.
- Plain, kind words. No medical claims or diagnoses; do not name conditions like scoliosis.
- Output only the JSON object.${examplesBlock(EXAMPLES)}`;

export const POSTURE_USER = "Here is my side-on photo. Check my posture.";

export const postureJsonSchema = js.obj({
  issues: js.arr(js.obj({ name: js.str(), severity: js.enumOf(SEVERITY), likely_causes: js.arr(js.str(), 1, 3) }), 0, 4),
  exercises: js.arr(js.obj({ name: js.str(), reps_or_time: js.str(), how: js.str() }), 3, 3),
  daily_habit: js.str(),
});

const issue = z.object({ name: text(120), severity: z.enum(SEVERITY), likely_causes: z.array(text(200)).min(1).max(3) }).strict();
const exercise = z.object({ name: text(120), reps_or_time: text(80), how: text(500) }).strict();

export const postureModelSchema = z
  .object({ issues: z.array(issue).max(4), exercises: z.array(exercise).length(3), daily_habit: text(500) })
  .strict();
export type PostureModel = z.infer<typeof postureModelSchema>;

export const postureResultSchema = z
  .object({
    issues: z.array(z.object({ name: z.string().min(1), severity: z.enum(SEVERITY), likely_causes: z.array(z.string().min(1)).min(1) }).strict()),
    exercises: z.array(z.object({ name: z.string().min(1), reps_or_time: z.string().min(1), how: z.string().min(1) }).strict()).length(3),
    daily_habit: z.string().min(1),
    disclaimer: z.literal(DISCLAIMER),
  })
  .strict();
export type PostureResult = z.infer<typeof postureResultSchema>;

export function postureFinalize(m: PostureModel): PostureResult {
  return postureResultSchema.parse({
    issues: m.issues.map((i) => ({ name: clip(i.name, 60), severity: i.severity, likely_causes: i.likely_causes.map((c) => clip(c, 120)) })),
    exercises: m.exercises.map((e) => ({ name: clip(e.name, 60), reps_or_time: clip(e.reps_or_time, 40), how: clip(e.how, 240) })),
    daily_habit: clip(m.daily_habit, 200),
    disclaimer: DISCLAIMER,
  });
}

export function postureSummary(r: PostureResult): string {
  const i = r.issues.length ? r.issues.map((x) => `${x.name} (${x.severity})`).join(", ") : "no clear issues";
  return clip(`Posture scan: ${i}; habit: ${r.daily_habit}`, 200);
}

export const POSTURE_EXAMPLES = EXAMPLES;
