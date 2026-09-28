// Fix round 1 (27 Sep 2026, BUGHUNT-2026-09-26-round-1.md), R1-14: the invite link names who invited you (GET /api/auth/invite).
// The whole Worker app on an in-memory D1 (fix-round-1-harness.ts); the API suite
// (test/api.test.ts, "fix round 1") checks the same on the test Worker where it can.
import { test } from "node:test";
import assert from "node:assert/strict";
import { APP_DIR, fakeD1, load, req, signUp, testEnv } from "./fix-round-1-harness.ts";

const m = await load("fix-round-1-visitor");

test("R1-14: GET /api/auth/invite?code= names who invited you (their name, else username), nothing else", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const a = await signUp(m, env, db, "r1-inviter@example.test");
  db.prepare("UPDATE profiles SET name = 'Sam' WHERE user_id = ?").run(a.id);
  db.prepare("UPDATE users SET username = 'sam_2061' WHERE id = ?").run(a.id);
  const code = (await req(m, env, "GET", "/api/invite", { token: a.token })).json.code;
  const r = await req(m, env, "GET", `/api/auth/invite?code=${code.toLowerCase()}`, { bypass: false });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json, { valid: true, name: "Sam (sam_2061)" }); // Release 4 (R2-12): the username the friends list shows
  db.prepare("UPDATE users SET username = NULL WHERE id = ?").run(a.id);
  assert.deepEqual((await req(m, env, "GET", `/api/auth/invite?code=${code}`, { bypass: false })).json, { valid: true, name: "Sam" });
  db.prepare("UPDATE users SET username = 'sam_2061' WHERE id = ?").run(a.id);
  db.prepare("UPDATE profiles SET name = NULL WHERE user_id = ?").run(a.id);
  assert.deepEqual((await req(m, env, "GET", `/api/auth/invite?code=${code}`, { bypass: false })).json, { valid: true, name: "sam_2061" });
  assert.deepEqual((await req(m, env, "GET", "/api/auth/invite?code=NOPE1234", { bypass: false })).json, { valid: false, name: null });
  assert.equal((await req(m, env, "GET", "/api/auth/invite?code=" + "x".repeat(80), { bypass: false })).status, 400);
  assert.ok(!r.text.includes("@"), "never an email address");
});
