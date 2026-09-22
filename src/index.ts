import { Hono } from "hono";
import type { Env } from "./env";
import { health } from "./routes/health";
import { fail } from "./lib/errors";

const app = new Hono<{ Bindings: Env }>();

/** One structured log line per request. No bodies, no photos, no keys. */
app.use("*", async (c, next) => {
  const started = Date.now();
  await next();
  console.log(
    JSON.stringify({
      route: new URL(c.req.url).pathname,
      method: c.req.method,
      status: c.res.status,
      ms: Date.now() - started,
    }),
  );
});

app.route("/", health);

app.notFound((c) => fail(c, "not_found", "No such route."));

app.onError((err, c) => {
  console.log(JSON.stringify({ error: String(err instanceof Error ? err.message : err) }));
  return fail(c, "server_error", "Something went wrong.");
});

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
