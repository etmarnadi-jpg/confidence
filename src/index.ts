// Worker entry: the API (src/app.ts) and the two cron triggers.
import type { Env } from "./env";
import { app } from "./app";
import { runHourly } from "./hourly";
import { runWeekly } from "./cron";

export default {
  fetch: app.fetch,
  async scheduled(event, env, ctx) {
    if (event.cron === "0 12 * * 1") ctx.waitUntil(runWeekly(env).then(() => undefined));
    if (event.cron === "0 * * * *") ctx.waitUntil(runHourly(env).then(() => undefined));
  },
} satisfies ExportedHandler<Env>;
