// §5.3 Outfit scan (vision model). The occasion changes the scoring.
import { z } from "zod";
import { clip, DISCLAIMER, examplesBlock, js, text } from "./common.ts";

export const OUTFIT_MAX_TOKENS = 900;

const EXAMPLES = [
  {
    score: 7,
    fit: { score: 8, note: "The jacket sits well on the shoulders and the trousers break cleanly." },
    colour: { score: 7, note: "Navy and white are safe and sharp; one warmer accent would lift it." },
    proportion: { score: 7, note: "The jacket length balances the leg line." },
    footwear: { score: 6, note: "Brown shoes work, but they look scuffed for an interview." },
    changes: ["Polish or swap the shoes for clean dark leather", "Add a plain tie for a formal office", "Press the trousers for a sharper crease"],
    keep: "The well-fitted navy jacket.",
  },
  {
    score: 5,
    fit: { score: 4, note: "The shirt is a size too big and billows at the waist." },
    colour: { score: 6, note: "Grey on grey is calm but flat for a night out." },
    proportion: { score: 5, note: "Long loose top shortens the legs." },
    footwear: { score: null, note: "Shoes are not visible in the photo." },
    changes: ["Choose a shirt one size down or tuck it in", "Add a colour: a dark green or burgundy layer", "Roll the sleeves once to show the wrists"],
    keep: "The dark slim jeans.",
  },
  {
    score: 9,
    fit: { score: 9, note: "Everything fits close without pulling." },
    colour: { score: 9, note: "Earth tones that match the season and each other." },
    proportion: { score: 8, note: "A cropped jacket over high-waisted trousers lengthens the legs." },
    footwear: { score: 9, note: "Clean white trainers keep it relaxed for a weekend brunch." },
    changes: ["Add a simple watch", "Try a slightly lighter shade of trousers in summer", "Keep the trainers this clean"],
    keep: "The colour palette.",
  },
];

export const OUTFIT_SYSTEM = `You are an honest, encouraging personal stylist. You see a photo of an outfit, worn by a person, a mannequin or a drawn figure. Rate it for the occasion the user gives.

Rules:
- The occasion changes the score: the same outfit can be a 9 for a casual weekend and a 4 for a job interview.
- score: the overall score 1-10 for this occasion.
- fit, colour, proportion and footwear each get a score 1-10 and a one-sentence note. If shoes are not visible, footwear.score is null and the note says so.
- changes: exactly 3 concrete, affordable changes for this occasion.
- keep: the one thing that works best.
- Talk about the clothes, never the person's body, face or looks.
- Output only the JSON object.${examplesBlock(EXAMPLES)}`;

export function outfitUserText(occasion: string): string {
  return `The occasion is: ${JSON.stringify(occasion)}. Rate this outfit for it.`;
}

const part = (nullable: boolean) =>
  js.obj({ score: nullable ? { anyOf: [js.int(1, 10), { type: "null" }] } : js.int(1, 10), note: js.str() });

export const outfitJsonSchema = js.obj({
  score: js.int(1, 10),
  fit: part(false),
  colour: part(false),
  proportion: part(false),
  footwear: part(true),
  changes: js.arr(js.str(), 3, 3),
  keep: js.str(),
});

const score = z.number().int().min(1).max(10);
const partZ = (nullable: boolean) => z.object({ score: nullable ? score.nullable() : score, note: text(400) }).strict();

export const outfitModelSchema = z
  .object({
    score,
    fit: partZ(false),
    colour: partZ(false),
    proportion: partZ(false),
    footwear: partZ(true),
    changes: z.array(text(300)).length(3),
    keep: text(300),
  })
  .strict();
export type OutfitModel = z.infer<typeof outfitModelSchema>;

const partOut = (nullable: boolean) => z.object({ score: nullable ? score.nullable() : score, note: z.string().min(1) }).strict();
export const outfitResultSchema = z
  .object({
    score,
    fit: partOut(false),
    colour: partOut(false),
    proportion: partOut(false),
    footwear: partOut(true),
    changes: z.array(z.string().min(1)).length(3),
    keep: z.string().min(1),
    occasion: z.string().min(1),
    disclaimer: z.literal(DISCLAIMER),
  })
  .strict();
export type OutfitResult = z.infer<typeof outfitResultSchema>;

export function outfitFinalize(m: OutfitModel, occasion: string): OutfitResult {
  const p = (x: { score: number | null; note: string }) => ({ score: x.score, note: clip(x.note, 200) });
  return outfitResultSchema.parse({
    score: m.score,
    fit: p(m.fit),
    colour: p(m.colour),
    proportion: p(m.proportion),
    footwear: p(m.footwear),
    changes: m.changes.map((c) => clip(c, 160)),
    keep: clip(m.keep, 160),
    occasion,
    disclaimer: DISCLAIMER,
  });
}

export function outfitSummary(r: OutfitResult): string {
  return clip(`Outfit scan for ${r.occasion}: ${r.score}/10; change: ${r.changes[0]}`, 200);
}

export const OUTFIT_EXAMPLES = EXAMPLES;
