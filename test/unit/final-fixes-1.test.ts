// Final fixes part 1 (27 Sep 2026, BUGHUNT-2026-09-27-round-2.md): the server side of Today.
// R2-7: unticking a task takes back the XP its tick paid (the task's, the badges and quest
// steps it earned, and the day's streak step with the day's last done task); ticking it again
// pays again, once. R2-3: someone who joins mid-week gets quests sized to the days left.
// The whole Worker app on an in-memory D1 (fix-round-1-harness.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { APP_DIR, count, fakeD1, flat, load, req, signUp, testEnv } from "./fix-round-1-harness.ts";

const m = await load("final-fixes-1");

const state = (db: any, id: string) => ({
  xp: count(db, "SELECT COALESCE(SUM(amount), 0) AS n FROM xp_events WHERE user_id = ?", id),
  badges: count(db, "SELECT COUNT(*) AS n FROM user_badges WHERE user_id = ?", id),
  quest: count(db, "SELECT COALESCE(SUM(progress), 0) AS n FROM quest_progress WHERE user_id = ?", id),
  streak: count(db, "SELECT COALESCE(MAX(current), 0) AS n FROM streaks WHERE user_id = ?", id),
});

test("R2-7: a new person's first tick and its untick: every XP it paid goes back; a new tick pays the same again", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const a = await signUp(m, env, db, "r2-7@example.test");
  const tasks = flat((await req(m, env, "GET", "/api/plan/today", { token: a.token })).json.slots);
  assert.ok(tasks.length >= 2, "two tasks today");
  const [t, u] = tasks;
  const zero = state(db, a.id);
  assert.equal(zero.xp, 0);

  const first = await req(m, env, "POST", `/api/tasks/${t.id}/complete`, { token: a.token, body: {} });
  assert.equal(first.status, 200, first.text);
  assert.ok(first.json.xp_breakdown.streak > 0 && first.json.xp_breakdown.badges > 0, "the first tick pays a streak day and a badge (Day One)");
  const ticked = state(db, a.id);
  assert.equal(ticked.xp, first.json.xp_awarded);

  const off = await req(m, env, "POST", `/api/tasks/${t.id}/uncomplete`, { token: a.token });
  assert.equal(off.status, 200, off.text);
  assert.equal(off.json.xp_taken_back, first.json.xp_awarded, "all of it");
  assert.equal(off.json.xp_total, 0);
  assert.deepEqual(state(db, a.id), zero, "XP, badges, quest steps and the streak are as before the tick");

  // Ticked again: the same pay again, once (not twice after a second untick-tick).
  const again = await req(m, env, "POST", `/api/tasks/${t.id}/complete`, { token: a.token, body: {} });
  assert.equal(again.json.xp_awarded, first.json.xp_awarded, again.text);
  assert.deepEqual(state(db, a.id), ticked);
  const repeat = await req(m, env, "POST", `/api/tasks/${t.id}/complete`, { token: a.token, body: {} });
  assert.equal(repeat.json.xp_awarded, 0, "a repeat tick pays nothing");
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM xp_events WHERE user_id = ? AND kind = 'task'", a.id), 1);

  // Two done tasks: unticking the first keeps the day's streak (the second still makes it active).
  const second = await req(m, env, "POST", `/api/tasks/${u.id}/complete`, { token: a.token, body: {} });
  assert.equal(second.status, 200, second.text);
  const both = state(db, a.id);
  const off1 = await req(m, env, "POST", `/api/tasks/${t.id}/uncomplete`, { token: a.token });
  assert.equal(state(db, a.id).streak, both.streak, "the day stays active");
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM xp_events WHERE user_id = ? AND kind = 'streak'", a.id), 1, "the streak day's XP stays");
  assert.ok(off1.json.xp_taken_back >= t.xp);
  const off2 = await req(m, env, "POST", `/api/tasks/${u.id}/uncomplete`, { token: a.token });
  assert.equal(off2.status, 200);
  assert.deepEqual(state(db, a.id), zero, "the last untick of the day takes the streak step back too");
  // Unticking a task that is not done takes nothing.
  const none = await req(m, env, "POST", `/api/tasks/${u.id}/uncomplete`, { token: a.token });
  assert.equal(none.json.xp_taken_back, 0);
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM tick_awards WHERE user_id = ?", a.id), 0, "no ledger rows left");
});

test("R2-3: quest targets fit the days left in the join week", async () => {
  const w = "2026-09-21"; // a Monday
  assert.equal(m.joinWeekTarget(20, w, null), 20, "no join day: whole week");
  assert.equal(m.joinWeekTarget(20, w, "2026-09-21"), 20, "joined on the Monday: whole week");
  assert.equal(m.joinWeekTarget(20, w, "2026-09-10"), 20, "joined before the week");
  assert.equal(m.joinWeekTarget(20, w, "2026-09-27"), 3, "joined on the Sunday: 1 day of 7");
  assert.equal(m.joinWeekTarget(5, w, "2026-09-27"), 1);
  assert.equal(m.joinWeekTarget(2, w, "2026-09-27"), 1, "at least 1");
  assert.equal(m.joinWeekTarget(20, w, "2026-09-24"), 12, "Thursday: 4 days of 7");
  assert.equal(m.joinWeekTarget(20, w, "2026-09-28"), 20, "a later week is whole");

  // Through the app: a person made on this week's Sunday gets 1-day quests.
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const a = await signUp(m, env, db, "r2-3@example.test");
  const monday = m.mondayOf(m.localDate("UTC"));
  const sunday = m.addDays(monday, 6);
  db.prepare("UPDATE users SET created_at = ? WHERE id = ?").run(`${sunday}T12:00:00.000Z`, a.id);
  const q = await req(m, env, "GET", "/api/quests", { token: a.token });
  assert.equal(q.status, 200, q.text);
  assert.equal(q.json.items.length, 3);
  for (const it of q.json.items) {
    const def = m.QUESTS.find((d: any) => d.key === it.key);
    assert.ok(def, it.key);
    assert.equal(it.target, Math.max(1, Math.ceil(def.target / 7)), `${it.key}: ${def.target} over 7 days is ${it.target} for 1 day`);
    assert.equal(it.xp, def.xp, "the XP stays");
  }
  // Next week is a whole week.
  db.prepare("DELETE FROM quest_progress WHERE user_id = ?").run(a.id);
  db.prepare("UPDATE users SET created_at = ? WHERE id = ?").run(`${m.addDays(monday, -7)}T12:00:00.000Z`, a.id);
  const whole = await req(m, env, "GET", "/api/quests", { token: a.token });
  for (const it of whole.json.items) assert.equal(it.target, m.QUESTS.find((d: any) => d.key === it.key).target);
});
