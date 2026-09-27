// Final fixes part 2 (Ethan, 27 Sep 2026): ages 13 and up, in the browser helpers.
import { test } from "node:test";
import assert from "node:assert/strict";

const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
};
const { mapFailure } = await import("../src/api.ts");
const q = await import("../src/quiz.ts");

test("403 photos_18 is a plain note, never the /age screen", () => {
  const f = mapFailure(403, { code: "photos_18", message: "Photo scans of you open at 18." }, "action");
  assert.deepEqual(f, { kind: "note", text: "Photo scans of you open at 18." });
  assert.equal(mapFailure(403, { code: "age_required", message: "x" }, "action").kind, "age");
});

test("question 1's answers read Under 13, 13 to 17, 18 or older", () => {
  const step = { step: 1, key: "age_band", type: "single" as const, question: "How old are you?", required: true, options: ["under_13", "13_17", "18_plus"] };
  assert.deepEqual(step.options.map((o) => q.optionLabel(step, o)), ["Under 13", "13 to 17", "18 or older"]);
});

test("the kept age answer: quiz question 1, the older age_18 answer, and under 13 drops everything", () => {
  store.clear();
  q.writePending({ age_band: "13_17", goals: ["social"] });
  assert.equal(q.ageBand(), "13_17");
  q.setAgeBand("18_plus");
  assert.equal(q.ageBand(), "18_plus", "the one asked on /start/account wins");
  q.setAgeBand(null);
  store.set("pending_quiz", JSON.stringify({ age_18: true, goals: ["social"] }));
  assert.deepEqual(q.readPending(), { goals: ["social"], age_band: "18_plus" }, "an answer from before 27 Sep 2026");
  assert.equal(q.ageBand(), "18_plus");
  q.writePending({ age_band: "under_13" });
  assert.equal(q.ageBand(), null, "under 13 is never a band");
  q.writeInvite("FRIEND1");
  q.setAgeBand("13_17");
  q.dropOnboarding();
  assert.equal(store.size, 0, "nothing they typed is kept");
});
