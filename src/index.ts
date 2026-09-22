import { Hono } from "hono";
import type { AppEnv, Env } from "./env";
import { health } from "./routes/health";
import { auth } from "./routes/auth";
import { users } from "./routes/users";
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

app.notFound((c) => fail(c, "not_found", "No such route."));

app.onError((err, c) => {
  if (err instanceof ApiError) return fail(c, err.code, err.message, err.extra);
  console.log(JSON.stringify({ error: String(err instanceof Error ? err.message : err) }));
  return fail(c, "server_error", "Something went wrong.");
});

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
