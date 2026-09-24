// Worker entry: the API (src/app.ts), the built files under /assets/, and the two
// cron triggers.
import type { Env } from "./env";
import { app } from "./app";
import { runHourly } from "./hourly";
import { runWeekly } from "./cron";

/**
 * BH-34: a missing file under /assets/ answers 404, not the app's page (a stale tab
 * that asks for an old chunk after a deploy must not get HTML). The assets layer's
 * single-page fallback would answer index.html, so /assets/* runs the Worker first
 * (wrangler.toml) and a text/html answer for such a path becomes a 404.
 */
export async function assetOr404(req: Request, env: Env): Promise<Response> {
  const res = env.ASSETS ? await env.ASSETS.fetch(req) : null;
  if (!res || res.status === 404 || (res.headers.get("content-type") ?? "").toLowerCase().startsWith("text/html")) {
    return new Response("Not found.\n", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  return res;
}

export default {
  fetch(req, env, ctx) {
    if (new URL(req.url).pathname.startsWith("/assets/")) return assetOr404(req, env);
    return app.fetch(req, env, ctx);
  },
  async scheduled(event, env, ctx) {
    if (event.cron === "0 12 * * 1") ctx.waitUntil(runWeekly(env).then(() => undefined));
    if (event.cron === "0 * * * *") ctx.waitUntil(runHourly(env).then(() => undefined));
  },
} satisfies ExportedHandler<Env>;
