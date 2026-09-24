// Phase G.2 (FULL-BUILD-SPEC §4, §1.13): real model answers recorded from the TEST
// Worker (scripts/record-model-output.mjs → test/fixtures/model-output/) are run
// through clean(), the function every displayed model text goes through. After
// clean() no string may hold an exclamation mark, an em or en dash, an emoji, the
// word Critique, or a word from the looks-AI copy list (WEBSITE-PREFERENCES.md,
// design spec §8).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { clean } from "../src/text.ts";

const DIR = fileURLToPath(new URL("./fixtures/model-output/", import.meta.url));
const files = readdirSync(DIR).filter((f) => f.endsWith(".json")).sort();

/** The looks-AI copy words, the design spec's banned words, and the other copy items. */
export const BANNED: Array<[string, RegExp]> = [
  ["unlock", /\bunlock/i],
  ["unleash", /\bunleash/i],
  ["elevate", /\belevat/i],
  ["empower", /\bempower/i],
  ["supercharge", /\bsupercharg/i],
  ["transform", /\btransform/i],
  ["next level", /\bnext[\s-]level\b/i],
  ["seamlessly", /\bseamless/i],
  ["effortlessly", /\beffortless/i],
  ["game-changer", /\bgame[\s-]?changer/i],
  ["journey", /\bjourney\b/i],
  ["AI-powered", /\bAI[\s-]powered\b/i],
  ["magic", /\bmagic/i],
  ["rocket metaphors", /\b(rocket|skyrocket|blast off|liftoff|to the moon)/i],
  ["trusted by", /\btrusted by\b/i],
  ["testimonials / stars", /[★☆]|\b5 stars\b/i],
  ["lorem ipsum", /\blorem\b|\bipsum\b/i],
  ["John Doe", /\bjohn doe\b/i],
  ["Test User", /\btest user\b/i],
  ["Get Started", /\bget started\b/i],
  ["Critique", /critique/i],
  ["exclamation mark", /!/],
  ["em dash", /—/],
  ["en dash", /–/],
  ["emoji", /\p{Extended_Pictographic}/u],
];

/** Every string value in a JSON value. */
function strings(x: unknown, out: string[] = []): string[] {
  if (typeof x === "string") out.push(x);
  else if (Array.isArray(x)) x.forEach((v) => strings(v, out));
  else if (x && typeof x === "object") Object.values(x).forEach((v) => strings(v, out));
  return out;
}

test("there are recorded answers for every model route", () => {
  for (const kind of ["plan-complete", "plan-today", "plan-week", "scan-physique", "scan-food", "scan-posture", "scan-outfit", "voice", "chat", "recipes"]) {
    assert.ok(files.some((f) => f.startsWith(`${kind}-`)), `no fixture for ${kind}`);
  }
});

for (const f of files) {
  test(`${f}: after clean(), zero looks-AI hits`, () => {
    const fx = JSON.parse(readFileSync(DIR + f, "utf8")) as { status: number; body: unknown };
    assert.ok(fx.status >= 200 && fx.status < 300, `recorded status ${fx.status}`);
    const texts = strings(fx.body).map(clean);
    assert.ok(texts.length > 0);
    const hits: string[] = [];
    for (const t of texts) for (const [name, re] of BANNED) if (re.test(t)) hits.push(`${name}: ${t.slice(0, 120)}`);
    assert.deepEqual(hits, []);
  });
}
