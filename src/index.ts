import { Hono } from "hono";
import type { AppEnv, Env } from "./env";
import { health } from "./routes/health";
import { auth } from "./routes/auth";
import { users } from "./routes/users";
import { quiz } from "./routes/quiz";
import { programs } from "./routes/programs";
import { plans } from "./routes/plans";
import { xp } from "./routes/xp";
import { quests } from "./routes/quests";
import { ops } from "./routes/ops";
import { coach } from "./routes/coach";
import { meals } from "./routes/meals";
import { workouts } from "./routes/workouts";
import { focus } from "./routes/focus";
import { stats } from "./routes/stats";
import { friends } from "./routes/friends";
import { push } from "./routes/push";
import { admin } from "./routes/admin";
import { runHourly } from "./hourly";
import { runWeekly } from "./cron";
import { ApiError, fail } from "./lib/errors";
import { rateLimit } from "./lib/ratelimit";

const app = new Hono<AppEnv>();

/** One structured log line per request: route, status, ms, user id. No bodies, photos, keys or query strings. */
app.use("*", async (c, next) => {
  const started = Date.now();
  await next();
  let userId: string | null = null;
  try {
    userId = c.get("userId") ?? null;
  } catch {
    userId = null;
  }
  console.log(
    JSON.stringify({
      route: new URL(c.req.url).pathname,
      method: c.req.method,
      status: c.res.status,
      ms: Date.now() - started,
      user_id: userId,
    }),
  );
});

app.use("*", rateLimit);

app.route("/", health);
app.route("/", auth);
app.route("/", users);
app.route("/", quiz);
app.route("/", programs);
app.route("/", plans);
app.route("/", xp);
app.route("/", quests);
app.route("/", ops);
app.route("/", coach);
app.route("/", meals);
app.route("/", workouts);
app.route("/", focus);
app.route("/", stats);
app.route("/", friends);
app.route("/", push);
app.route("/", admin);

app.notFound((c) => fail(c, "not_found", "No such route."));

app.onError((err, c) => {
  if (err instanceof ApiError) return fail(c, err.code, err.message, err.extra);
  console.log(JSON.stringify({ error: String(err instanceof Error ? err.message : err) }));
  return fail(c, "server_error", "Something went wrong.");
});

export default {
  fetch: app.fetch,
  async scheduled(event, env, ctx) {
    if (event.cron === "0 12 * * 1") ctx.waitUntil(runWeekly(env).then(() => undefined));
    if (event.cron === "0 * * * *") ctx.waitUntil(runHourly(env).then(() => undefined));
  },
} satisfies ExportedHandler<Env>;
