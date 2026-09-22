// POST /api/ops/cron/weekly and /api/ops/cron/hourly (added) — runs the weekly cron's function on demand,
// so the suite can prove it without waiting for Monday. Admin token only.
import { Hono, type MiddlewareHandler } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { fail } from "../lib/errors";
import { safeEqual } from "../lib/crypto";
import { body, check } from "../lib/validate";
import { isDate, isoWeekday } from "../lib/dates";
import { runWeekly } from "../cron";
import { runHourly } from "../hourly";

export const ops = new Hono<AppEnv>();

/** ADMIN_TOKEN only (no admin session): these run the crons on demand. */
const requireAdminToken: MiddlewareHandler<AppEnv> = async (c, next) => {
  const auth = c.req.header("authorization") ?? "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!c.env.ADMIN_TOKEN || !token || !safeEqual(token, c.env.ADMIN_TOKEN)) return fail(c, "forbidden", "Admin only.");
  await next();
};
ops.use("/api/ops/*", requireAdminToken);

ops.post("/api/ops/cron/weekly", async (c) => {
  const input = await body(
    c,
    z
      .object({
        week_start: z.string().refine((s) => isDate(s) && isoWeekday(s) === 1, "A Monday, like 2026-09-28.").optional(),
        user_id: z.string().min(1).max(40).optional(),
      })
      .strict(),
  );
  return c.json(await runWeekly(c.env, { weekStart: input.week_start, userId: input.user_id }));
});

// POST /api/ops/cron/hourly { weekly?: false } — the hourly cron's function on demand.
// No time override: tests shift times in the TEST D1 instead. `weekly: false`
// skips the weekly-plan step (a model call) when a check does not need it.
ops.post("/api/ops/cron/hourly", async (c) => {
  const raw = (await c.req.text()).trim();
  let parsed: unknown = {};
  try {
    parsed = raw ? JSON.parse(raw) : {};
  } catch {
    return fail(c, "validation_failed", "The body must be JSON.");
  }
  const input = check(z.object({ weekly: z.boolean().optional() }).strict(), parsed);
  return c.json(await runHourly(c.env, { weekly: input.weekly }));
});
