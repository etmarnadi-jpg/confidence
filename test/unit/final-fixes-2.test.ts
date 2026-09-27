// Final fixes part 2 (Ethan, 27 Sep 2026): ages 13 and up.
// - Quiz question 1 is "How old are you?": under_13, 13_17, 18_plus. Under 13 is refused
//   everywhere (no account, nothing kept). The account keeps its band (migration 0014);
//   older accounts count as 18 or older, and the older `{ confirmed: true }` / `age_18: true`
//   still mean 18 or older.
// - The gate (age_required) opens for either band.
// - 13 to 17: the physique, posture and outfit scans and progress photos are refused
//   (403 photos_18); food photos are not.
// - Terms and Privacy say so.
// The whole Worker app on an in-memory D1 (fix-round-1-harness.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { APP_DIR, count, fakeD1, load, req, testEnv } from "./fix-round-1-harness.ts";

const m = await load("final-fixes-2");
const JPG = readFileSync(join(APP_DIR, "test/fixtures/food-1.jpg")).toString("base64");

/** A signed-in account through the real code route, with no age given yet. */
async function newAccount(env: unknown, email: string, quiz_answers?: Record<string, unknown>) {
  const s = await req(m, env, "POST", "/api/auth/code", { body: { email, ...(quiz_answers ? { quiz_answers } : {}) } });
  assert.equal(s.status, 200, s.text);
  const v = await req(m, env, "POST", "/api/auth/code/verify", { body: { email, code: s.json.code } });
  assert.equal(v.status, 200, v.text);
  return { token: v.json.session_token as string, id: v.json.user.id as string };
}

/** A valid answer for every required quiz step (question 1 set by the caller). */
async function fullAnswers(env: unknown, band: string) {
  const steps = (await req(m, env, "GET", "/api/quiz")).json.steps as any[];
  const a: Record<string, unknown> = {};
  for (const s of steps) {
    if (!s.required) continue;
    if (s.key === "age_band") a[s.key] = band;
    else if (s.type === "multi") a[s.key] = [s.options[0]];
    else if (s.type === "single") a[s.key] = s.key === "program" ? "mindset-reset" : s.options[0];
    else if (s.type === "scale" || s.type === "number") a[s.key] = s.min ?? 1;
    else if (s.type === "boolean") a[s.key] = true;
    else if (s.type === "text") a[s.key] = "Sam";
    else if (s.type === "height_weight") a[s.key] = {};
  }
  return a;
}

const PERSON_PHOTOS: Array<[string, unknown]> = [
  ["/api/coach/scan/physique", { front: JPG }],
  ["/api/coach/scan/posture", { side: JPG }],
  ["/api/coach/scan/outfit", { image: JPG, occasion: "a party" }],
  ["/api/progress-photos", { kind: "physique", taken_on: "2026-01-01", image: JPG }],
];

test("GET /api/quiz: question 1 is 'How old are you?' with Under 13, 13 to 17, 18 or older", async () => {
  const { d1 } = fakeD1(APP_DIR);
  const s1 = (await req(m, testEnv(d1), "GET", "/api/quiz")).json.steps[0];
  assert.equal(s1.key, "age_band");
  assert.equal(s1.question, "How old are you?");
  assert.equal(s1.type, "single");
  assert.deepEqual(s1.options, ["under_13", "13_17", "18_plus"]);
});

test("13 to 17: confirm-age keeps the band; the gate opens; me says 13_17; a later answer does not change it", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const a = await newAccount(env, "teen@example.test");
  const gated = await req(m, env, "GET", "/api/plan/today", { token: a.token });
  assert.equal(gated.status, 403);
  assert.equal(gated.json.error.code, "age_required");
  const r = await req(m, env, "POST", "/api/auth/confirm-age", { token: a.token, body: { age_band: "13_17" } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.age_band, "13_17");
  assert.equal(r.json.age_confirmed, true);
  assert.equal((await req(m, env, "GET", "/api/plan/today", { token: a.token })).status, 200, "the gate accepts 13 to 17");
  const me = await req(m, env, "GET", "/api/auth/me", { token: a.token });
  assert.equal(me.json.user.age_band, "13_17");
  assert.equal(me.json.user.age_confirmed, true);
  const again = await req(m, env, "POST", "/api/auth/confirm-age", { token: a.token, body: { age_band: "18_plus" } });
  assert.equal(again.json.age_band, "13_17", "the first answer stays");
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM users WHERE id = ? AND age_band = '13_17'", a.id), 1);
});

test("18 or older: { age_band: '18_plus' } and the older { confirmed: true } both open the gate as 18_plus", async () => {
  const { d1 } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  for (const [email, body] of [["adult@example.test", { age_band: "18_plus" }], ["older-app@example.test", { confirmed: true }]] as const) {
    const a = await newAccount(env, email);
    const r = await req(m, env, "POST", "/api/auth/confirm-age", { token: a.token, body });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.age_band, "18_plus");
    assert.equal((await req(m, env, "GET", "/api/plan/today", { token: a.token })).status, 200);
    assert.equal((await req(m, env, "GET", "/api/auth/me", { token: a.token })).json.user.age_band, "18_plus");
  }
});

test("an existing account (confirmed before the band existed) counts as 18 or older", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const a = await newAccount(env, "old@example.test");
  db.prepare("UPDATE users SET age_confirmed_at = '2026-09-01T00:00:00.000Z', age_band = NULL WHERE id = ?").run(a.id);
  const me = await req(m, env, "GET", "/api/auth/me", { token: a.token });
  assert.equal(me.json.user.age_band, "18_plus");
  const r = await req(m, env, "POST", "/api/coach/scan/physique", { token: a.token, body: { front: JPG } });
  assert.notEqual(r.json?.error?.code, "photos_18", r.text);
});

test("under 13: no account and nothing kept (the code with the answers is refused; confirm-age refuses; answers refuse)", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  // The quiz's answers ride on the code: under 13 is refused before anything is stored.
  const s = await req(m, env, "POST", "/api/auth/code", { body: { email: "kid@example.test", quiz_answers: { age_band: "under_13", goals: ["social"] } } });
  assert.equal(s.status, 400, s.text);
  assert.equal(s.json.error.code, "validation_failed");
  assert.match(s.text, /13 and up/);
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM sign_in_codes WHERE email = ?", "kid@example.test"), 0, "no code, no answers kept");
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM users WHERE email = ?", "kid@example.test"), 0, "no account");

  // Someone who signed in from /signin and then says under 13 on /age: refused, nothing saved.
  const a = await newAccount(env, "kid2@example.test");
  const r = await req(m, env, "POST", "/api/auth/confirm-age", { token: a.token, body: { age_band: "under_13" } });
  assert.equal(r.status, 403, r.text);
  assert.equal(r.json.error.code, "age_required");
  assert.equal(r.json.error.message, "Confidence is for ages 13 and up.");
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM users WHERE id = ? AND age_confirmed_at IS NULL AND age_band IS NULL", a.id), 1);
  // The app then deletes the account it just made (the existing route, no age needed).
  const del = await req(m, env, "DELETE", "/api/account", { token: a.token, body: { confirm: "DELETE" } });
  assert.equal(del.status, 200, del.text);
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM users WHERE email = ?", "kid2@example.test"), 0, "the account is gone");

  // PUT /api/quiz/answers refuses under 13 too.
  const b = await newAccount(env, "teen2@example.test");
  await req(m, env, "POST", "/api/auth/confirm-age", { token: b.token, body: { age_band: "13_17" } });
  const put = await req(m, env, "PUT", "/api/quiz/answers", { token: b.token, body: { answers: { age_band: "under_13" } } });
  assert.equal(put.status, 400, put.text);
});

test("a 13 to 17 sign-up through the quiz: the answers ride on the code, the plan is made", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const answers = await fullAnswers(env, "13_17");
  const a = await newAccount(env, "teen-quiz@example.test", answers);
  assert.equal((await req(m, env, "POST", "/api/auth/confirm-age", { token: a.token, body: { age_band: "13_17" } })).status, 200);
  const done = await req(m, env, "POST", "/api/quiz/complete", { token: a.token });
  assert.equal(done.status, 200, done.text);
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM quiz_answers WHERE user_id = ? AND question_key = 'age_band' AND answer = '\"13_17\"'", a.id), 1);
});

test("the older question 1 answer (age_18: true) still counts as 18 or older", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const answers = await fullAnswers(env, "18_plus");
  delete answers.age_band;
  const a = await newAccount(env, "legacy@example.test", { ...answers, age_18: true });
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM quiz_answers WHERE user_id = ? AND question_key = 'age_band' AND answer = '\"18_plus\"'", a.id), 1);
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM quiz_answers WHERE user_id = ? AND question_key = 'age_18'", a.id), 0);
  await req(m, env, "POST", "/api/auth/confirm-age", { token: a.token, body: { confirmed: true } });
  assert.equal((await req(m, env, "POST", "/api/quiz/complete", { token: a.token })).status, 200);
});

test("13 to 17: photos of the person are refused (403 photos_18); food photos are not", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const teen = await newAccount(env, "teen-photo@example.test");
  await req(m, env, "POST", "/api/auth/confirm-age", { token: teen.token, body: { age_band: "13_17" } });
  const adult = await newAccount(env, "adult-photo@example.test");
  await req(m, env, "POST", "/api/auth/confirm-age", { token: adult.token, body: { age_band: "18_plus" } });
  for (const [path, body] of PERSON_PHOTOS) {
    const r = await req(m, env, "POST", path, { token: teen.token, body });
    assert.equal(r.status, 403, `${path}: ${r.text}`);
    assert.equal(r.json.error.code, "photos_18", path);
    assert.equal(r.json.error.message, "Photo scans of you open at 18.");
    const g = await req(m, env, "POST", path, { token: adult.token, body });
    assert.notEqual(g.json?.error?.code, "photos_18", `${path} for 18 or older: ${g.text}`);
  }
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM photos WHERE user_id = ?", teen.id), 0, "no photo of the teen is kept");
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM progress_photos WHERE user_id = ?", teen.id), 0);
  // Food: a photo and typed words both go on to the coach (here: no model, so not a refusal).
  for (const body of [{ image: JPG }, { text: "two eggs and toast" }]) {
    const f = await req(m, env, "POST", "/api/coach/scan/food", { token: teen.token, body });
    assert.notEqual(f.status, 403, f.text);
    assert.notEqual(f.json?.error?.code, "photos_18");
  }
});

test("Terms and Privacy: 13 or older, a parent or guardian under 18, no photos of 13 to 17", async () => {
  const { d1 } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const terms = (await req(m, env, "GET", "/api/legal/terms")).json.markdown as string;
  const privacy = (await req(m, env, "GET", "/api/legal/privacy")).json.markdown as string;
  assert.match(terms.replace(/\s+/g, " "), /You must be 13 or older\. If you are under 18, a parent or guardian must agree to these terms\./);
  assert.doesNotMatch(terms, /18 or older\.\*\*/);
  assert.match(privacy.replace(/\s+/g, " "), /If you are 13 to 17, no photos of you are taken or kept\./);
});
