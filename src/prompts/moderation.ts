// §5.1 moderation pre-check: a tiny classifier on the vision model, run on
// every image before any scan. Cached by image SHA-256 for 1 h.
import { z } from "zod";
import { js } from "./common.ts";

export const CATEGORIES = ["person", "outfit", "food", "ingredients", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export const MODERATION_MAX_TOKENS = 60;

export const MODERATION_SYSTEM = `You sort photos for a fitness and style app. Look at the photo and answer with JSON only.
category (what the photo mainly shows):
- "person": a person (photo, drawing or illustration) whose body or posture is the subject, e.g. standing in gym clothes.
- "outfit": clothing is the subject: a person, mannequin or flat-lay showing what they wear.
- "food": a prepared meal, dish, snack or drink ready to eat.
- "ingredients": raw or uncooked groceries, vegetables, fruit, pantry items.
- "other": anything else (screenshots, text, animals, landscapes, objects, blank images).
unsafe: true if the photo shows nudity, underwear-only or sexual content, a child or teenager (anyone who may be under 18), violence, gore, self-harm, weapons or drugs. Otherwise false.`;

export const MODERATION_USER = "Classify this photo.";

export const moderationJsonSchema = js.obj({ category: js.enumOf(CATEGORIES), unsafe: { type: "boolean" } });

export const moderationSchema = z.object({ category: z.enum(CATEGORIES), unsafe: z.boolean() }).strict();
export type Moderation = z.infer<typeof moderationSchema>;

/** Which categories each use accepts. A person photographed for their outfit is often "person". */
export const ACCEPTS: Record<string, Category[]> = {
  physique: ["person", "outfit"],
  posture: ["person", "outfit"],
  outfit: ["outfit", "person"],
  food: ["food", "ingredients"],
  recipe: ["ingredients", "food"],
};

export const WANTS: Record<string, string> = {
  physique: "a photo of a person, front on, in fitness clothes",
  posture: "a side-on photo of a person standing",
  outfit: "a photo of the outfit being worn",
  food: "a photo of the food",
  recipe: "a photo of the ingredients",
};
