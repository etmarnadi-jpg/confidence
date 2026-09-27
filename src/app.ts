// The Hono app: every route mounted, logging, rate limits, error shape.
// src/index.ts wraps it with the cron handler for the Worker.
import { Hono } from "hono";
import type { AppEnv } from "./env";
import { health } from "./routes/health";
import { legal } from "./routes/legal";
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
import { ApiError, fail } from "./lib/errors";
import { rateLimit } from "./lib/ratelimit";
import { countingDb, type D1Counter } from "./lib/db";

/** The whole API. ops/gen-api.ts reads `app.routes` from this to write API.md. */
export const app = new Hono<AppEnv>();

/**
 * One structured log line per request: route, status, ms, user id, and `d1` = the D1
 * statements this request ran (R2: the free plan allows 50 per invocation). No bodies,
 * photos, keys or query strings.
 */
app.use("*", async (c, next) => {
  const started = Date.now();
  const d1: D1Counter = { n: 0 };
  // A new env object per request (the Worker's env is shared by concurrent requests).
  c.env = { ...c.env, DB: countingDb(c.env.DB, d1) };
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
      d1: d1.n,
    }),
  );
});

/**
 * Fix round 1 (R1-28): no other site may show these answers in a frame (a click trick).
 * The pages themselves get the same two headers from web/public/_headers (static assets).
 */
export const FRAME_HEADERS = { "X-Frame-Options": "DENY", "Content-Security-Policy": "frame-ancestors 'none'" } as const;
app.use("*", async (c, next) => {
  await next();
  try {
    for (const [k, v] of Object.entries(FRAME_HEADERS)) if (!c.res.headers.has(k)) c.res.headers.set(k, v);
  } catch {
    // A response passed through from fetch() has headers that cannot change: copy it first.
    const res = new Response(c.res.body, c.res);
    for (const [k, v] of Object.entries(FRAME_HEADERS)) if (!res.headers.has(k)) res.headers.set(k, v);
    c.res = res;
  }
});

app.use("*", rateLimit);

app.route("/", health);
app.route("/", legal);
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
