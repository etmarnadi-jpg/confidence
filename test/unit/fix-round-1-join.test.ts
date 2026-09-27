// Fix round 1 (27 Sep 2026, BUGHUNT-2026-09-26-round-1.md), R1-1 (must) and R1-8: a new person is never marked down for days before they joined: the plan starts on the join day; the Monday rebuild, Stats and the week count from it; those days cannot be ticked.
// The whole Worker app on an in-memory D1 (fix-round-1-harness.ts); the API suite
// (test/api.test.ts, "fix round 1") checks the same on the test Worker where it can.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, APP_DIR, addPlan, addTask, count, fakeD1, flat, load, req, signUp, stamp, testEnv } from "./fix-round-1-harness.ts";

const m = await load("fix-round-1-join");

test("R1-1: a new person's plan starts on the join day; the week before it is empty", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const a = await signUp(m, env, db, "r1-join@example.test");
  const today = m.localDate("UTC");
  const r = await req(m, env, "GET", "/api/plan/today", { token: a.token });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.joined_on, today);
  assert.ok(flat(r.json.slots).length >= 3, "today is planned");
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM plan_tasks WHERE user_id = ? AND date < ?", a.id, today), 0, "no plan row before the join day");
  assert.ok(count(db, "SELECT COUNT(*) AS n FROM plan_tasks WHERE user_id = ? AND date >= ?", a.id, today) >= 3);
  const w = await req(m, env, "GET", "/api/plan/week", { token: a.token });
  assert.equal(w.json.days.length, 7);
  for (const d of w.json.days) {
    if (d.date < today) assert.equal(d.tasks.length, 0, `${d.date} is before the join day`);
    else assert.ok(d.tasks.length >= 3, `${d.date} is planned`);
  }
  // A regenerate keeps the join week's early days empty too.
  const g = await req(m, env, "POST", "/api/plan/generate", { token: a.token, body: { fallback: true } });
  assert.equal(g.status, 200, g.text);
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM plan_tasks WHERE user_id = ? AND date < ?", a.id, today), 0);
});

test("R1-1: the Monday rebuild, Stats and the week ignore days before joining; R1-8: those tasks cannot be ticked", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const a = await signUp(m, env, db, "r1-monday@example.test");
  const today = m.localDate("UTC");
  const thisMon = m.mondayOf(today);
  const lastMon = m.addDays(thisMon, -7);
  const joinSun = m.addDays(thisMon, -1);
  // A joined last Sunday (as the bug hunt's user C); an older plan put 24 tasks on Mon-Sat.
  db.prepare("UPDATE users SET created_at = ? WHERE id = ?").run(`${joinSun}T03:08:00.000Z`, a.id);
  db.prepare(
    "INSERT INTO confidence_history (id, user_id, week_start, score, social, fitness, mindset, looks, completion_pct, created_at, updated_at) VALUES ('CH1', ?, ?, 66, 61, 82, 52, 60, NULL, ?, ?)",
  ).run(a.id, lastMon, stamp, stamp);
  const plan = addPlan(db, a.id, lastMon);
  const goals = ["social", "fitness", "mindset", "social"];
  const early: string[] = [];
  for (let i = 0; i < 6; i++) for (const g of goals) early.push(addTask(db, a.id, plan, m.addDays(lastMon, i), g, false));
  for (const g of goals) addTask(db, a.id, plan, joinSun, g, true); // every task of the join day done

  const run = await req(m, env, "POST", "/api/ops/cron/weekly", { body: { week_start: thisMon, user_id: a.id }, headers: { authorization: `Bearer ${ADMIN}` } });
  assert.equal(run.status, 200, run.text);
  const row = db.prepare("SELECT score, social, fitness, mindset, completion_pct FROM confidence_history WHERE user_id = ? AND week_start = ?").get(a.id, thisMon) as any;
  assert.ok(row, "the Monday rebuild wrote this week's row");
  // 0.7 × prev + 0.3 × 100 on each bar: every bar goes UP after a perfect first day.
  assert.deepEqual({ social: row.social, fitness: row.fitness, mindset: row.mindset }, { social: 73, fitness: 87, mindset: 66 });
  assert.equal(row.completion_pct, 100, "only the join day counts");
  assert.ok(row.score > 66, `score ${row.score} after a perfect first day (was 49 before the fix)`);

  const st = await req(m, env, "GET", "/api/stats/overview", { token: a.token });
  assert.equal(st.status, 200, st.text);
  const lw = st.json.completion_pct.find((w: any) => w.week_start === lastMon);
  assert.deepEqual({ pct: lw.pct, done: lw.done, tasks: lw.tasks }, { pct: 100, done: 4, tasks: 4 }, "Stats counts the join day only");

  const lwv = await req(m, env, "GET", `/api/plan/week?week_start=${lastMon}`, { token: a.token });
  assert.deepEqual(lwv.json.days.map((d: any) => d.tasks.length), [0, 0, 0, 0, 0, 0, 4], "the week shows no task before the join day");

  const tick = await req(m, env, "POST", `/api/tasks/${early[0]}/complete`, { token: a.token, body: {} });
  assert.equal(tick.status, 400, "R1-8: a task before the join day cannot be ticked (calendar K: own day only)");
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM xp_events WHERE user_id = ? AND kind IN ('task', 'streak')", a.id), 0, "no XP, no streak");
});
