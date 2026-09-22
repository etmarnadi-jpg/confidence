import { Hono } from "hono";
import type { AppEnv } from "../env";
import { gate } from "../lib/gate";
import { fail } from "../lib/errors";
import { nowIso } from "../lib/ids";
import { PROGRAMS, PROGRAM_BY_SLUG } from "../lib/seed";
import { daysBetween } from "../lib/dates";
import { todayFor, userCtx, type UserCtx } from "../lib/plans";
import type { Program } from "../lib/plan-shape";

export const programs = new Hono<AppEnv>();
gate(programs, "/api/programs");

const brief = (p: Program) => ({ slug: p.slug, name: p.name, days: p.days, goal: p.goal, description: p.description });

/** { program, day, days, pct }: day X of Y (clamped), pct = round(day / days × 100), e.g. 11/66 → 17. */
export function currentProgram(u: UserCtx) {
  if (!u.program || !u.program_started_on) return { program: null, day: 0, days: 0, pct: 0 };
  const day = Math.min(u.program.days, Math.max(1, daysBetween(u.program_started_on, todayFor(u)) + 1));
  return { program: { ...brief(u.program), started_on: u.program_started_on }, day, days: u.program.days, pct: Math.round((day / u.program.days) * 100) };
}

programs.get("/api/programs", (c) => c.json({ items: PROGRAMS.map(brief) }));

programs.get("/api/programs/current", async (c) => c.json(currentProgram(await userCtx(c.env, c.get("userId")))));

programs.post("/api/programs/:slug/start", async (c) => {
  const p = PROGRAM_BY_SLUG.get(c.req.param("slug"));
  if (!p) return fail(c, "not_found", "No such program.");
  const userId = c.get("userId");
  const u = await userCtx(c.env, userId);
  await c.env.DB.prepare("UPDATE profiles SET current_program_id = ?, program_started_on = ?, updated_at = ? WHERE user_id = ?")
    .bind(p.slug, todayFor(u), nowIso(), userId)
    .run();
  return c.json(currentProgram(await userCtx(c.env, userId)));
});
