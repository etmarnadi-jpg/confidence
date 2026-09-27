// Fix round 1 (27 Sep 2026, BUGHUNT-2026-09-26-round-1.md), R1-5, R1-6, R1-7, R1-9, R1-25: XP paid once, limits a time zone cannot reset, one focus session at a time, the focus share counted, the first-friend badge at once.
// The whole Worker app on an in-memory D1 (fix-round-1-harness.ts); the API suite
// (test/api.test.ts, "fix round 1") checks the same on the test Worker where it can.
import { test } from "node:test";
import assert from "node:assert/strict";
import { APP_DIR, count, fakeD1, flat, load, nextSeq, req, signUp, testEnv } from "./fix-round-1-harness.ts";

const m = await load("fix-round-1-xp");

test("R1-5: untick, re-plan, tick again: the task keeps its id and is paid once (R2-7: the untick took the first pay back)", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const a = await signUp(m, env, db, "r1-xp@example.test");
  const p = await req(m, env, "GET", "/api/plan/today", { token: a.token });
  const t = flat(p.json.slots).find((x: any) => x.task_key);
  assert.ok(t, "a library task today");
  const first = await req(m, env, "POST", `/api/tasks/${t.id}/complete`, { token: a.token, body: {} });
  assert.equal(first.json.xp_breakdown.task, t.xp);
  const off = await req(m, env, "POST", `/api/tasks/${t.id}/uncomplete`, { token: a.token });
  assert.equal(off.status, 200);
  assert.equal(off.json.xp_taken_back, first.json.xp_awarded, "R2-7: the untick takes back what the tick paid");
  const g = await req(m, env, "POST", "/api/plan/generate", { token: a.token, body: { fallback: true } });
  assert.equal(g.status, 200, g.text);
  const again = flat((await req(m, env, "GET", "/api/plan/today", { token: a.token })).json.slots).filter((x: any) => x.task_key === t.task_key);
  assert.deepEqual(again.map((x: any) => x.id), [t.id], "the unticked task stayed (same id, no copy)");
  const second = await req(m, env, "POST", `/api/tasks/${t.id}/complete`, { token: a.token, body: {} });
  assert.equal(second.status, 200);
  assert.equal(second.json.xp_breakdown.task, t.xp, "R2-7: paid again, since the untick took it back");
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM xp_events WHERE user_id = ? AND kind = 'task'", a.id), 1, "one task XP event");

  // A copy with a new id (for example the task deleted and the week planned again): still no second pay.
  const plan = db.prepare("SELECT plan_id FROM plan_tasks WHERE id = ?").get(t.id) as { plan_id: string };
  const copy = `TASK${String(nextSeq()).padStart(22, "0")}`;
  db.prepare(
    "INSERT INTO plan_tasks (id, plan_id, user_id, date, slot, position, title, minutes, xp, kind, goal, task_key, custom, created_at, updated_at) SELECT ?, plan_id, user_id, date, slot, 99, title, minutes, xp, kind, goal, task_key, 0, created_at, updated_at FROM plan_tasks WHERE id = ?",
  ).run(copy, t.id);
  assert.ok(plan.plan_id);
  const third = await req(m, env, "POST", `/api/tasks/${copy}/complete`, { token: a.token, body: {} });
  assert.equal(third.status, 200, third.text);
  assert.equal(third.json.xp_breakdown.task, 0, "the same library task on the same day pays once");
  assert.equal(third.json.xp_breakdown.quests, 0, "and moves no quest");
});

test("R1-6: changing the time zone carries today's limits to the new local day", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const a = await signUp(m, env, db, "r1-tz@example.test");
  assert.equal((await req(m, env, "GET", "/api/plan/today", { token: a.token })).status, 200);
  const g1 = await req(m, env, "POST", "/api/plan/generate", { token: a.token, body: { fallback: true } });
  assert.equal(g1.status, 200, g1.text);
  const g2 = await req(m, env, "POST", "/api/plan/generate", { token: a.token, body: { fallback: true } });
  assert.equal(g2.status, 429, "the day's one plan change is used");
  for (const tz of ["Etc/GMT+12", "Pacific/Kiritimati", "UTC"]) {
    assert.equal((await req(m, env, "PATCH", "/api/profile", { token: a.token, body: { timezone: tz } })).status, 200);
    const g = await req(m, env, "POST", "/api/plan/generate", { token: a.token, body: { fallback: true } });
    assert.equal(g.status, 429, `${tz}: a new zone gives no fresh plan change (${g.text.slice(0, 80)})`);
    assert.equal(g.json.error.code, "limit_reached");
  }
  const u = await req(m, env, "GET", "/api/usage", { token: a.token });
  assert.equal(u.json.usage.plan_regen.used, 1);
});

test("R1-7: four focus starts at once make one running session (the others 409)", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  // The in-memory D1 answers at once, so four requests never overlap by themselves. As on
  // Cloudflare, where each statement is a network trip, each "is one running?" read is held
  // 20 ms here, so all four reads happen before any insert (the bug hunt's race).
  const slow = {
    ...d1,
    prepare: (sql: string) => {
      const st = d1.prepare(sql);
      if (!/status = 'running' LIMIT 1/.test(sql)) return st;
      const wrap = (x: any): any => ({ ...x, bind: (...a: unknown[]) => wrap(x.bind(...a)), first: async (...a: unknown[]) => { const r = await x.first(...a); await new Promise((ok) => setTimeout(ok, 20)); return r; } });
      return wrap(st);
    },
  };
  const env = testEnv(slow);
  const a = await signUp(m, env, db, "r1-focus@example.test");
  const rs = await Promise.all([0, 1, 2, 3].map(() => req(m, env, "POST", "/api/focus/sessions", { token: a.token, body: { length_min: 25 } })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [201, 409, 409, 409]);
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM focus_sessions WHERE user_id = ? AND status = 'running'", a.id), 1);
  const won = rs.find((r) => r.status === 201)!.json.session.id;
  assert.ok(rs.filter((r) => r.status === 409).every((r) => r.json.error.session_id === won), "the 409 names the running session");
});

test("R1-9: the focus share is counted from the plan's rows, never the model's number", () => {
  const row = (goal: string, task_key: string | null = "k") => ({ date: "2026-09-27", slot: "morning", position: 0, title: "t", one_line: "", why: "", minutes: 5, xp: 10, icon: "star", kind: "do", goal, task_key });
  const rows = [...Array(17).fill(0).map(() => row("social")), ...Array(7).fill(0).map(() => row("fitness")), ...Array(4).fill(0).map(() => row("mindset", "evening_review"))];
  assert.deepEqual(m.modelFocus("Social Confidence", rows, ["social"]), { label: "Social Confidence", goal: "social", pct: 61 }, "17 of 28 = 61%, not the model's 73");
  assert.deepEqual(m.modelFocus("Speak up", rows, ["fitness"]), { label: "Social Confidence", goal: "social", pct: 61 }, "a label that names no goal → the goal with the most tasks");
  assert.equal(m.modelFocus("Fitness Confidence", rows, []).pct, 25);
});

test("R1-25: signing up through a friend's invite gives the owner the first-friend badge at once", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const a = await signUp(m, env, db, "r1-owner@example.test");
  const inv = await req(m, env, "GET", "/api/invite", { token: a.token });
  assert.equal(inv.status, 200, inv.text);
  await signUp(m, env, db, "r1-friend@example.test", { invite_code: inv.json.code });
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM user_badges WHERE user_id = ? AND badge_key = 'first_friend'", a.id), 1);
});
