// POST /api/ops/cron/weekly (added) — runs the weekly cron's function on demand,
// so the suite can prove it without waiting for Monday. Admin token only.
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { fail } from "../lib/errors";
import { safeEqual } from "../lib/crypto";
import { body } from "../lib/validate";
import { isDate, isoWeekday } from "../lib/dates";
import { runWeekly } from "../cron";

export const ops = new Hono<AppEnv>();

ops.use("/api/ops/*", async (c, next) => {
  const auth = c.req.header("authorization") ?? "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!c.env.ADMIN_TOKEN || !token || !safeEqual(token, c.env.ADMIN_TOKEN)) return fail(c, "forbidden", "Admin only.");
  await next();
});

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
