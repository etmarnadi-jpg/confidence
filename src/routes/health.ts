import { Hono } from "hono";
import type { AppEnv } from "../env";
import { VERSION } from "../env";
import { pingModel } from "../lib/llm";
import { inviteOnly } from "../lib/settings";

export const health = new Hono<AppEnv>();

health.get("/api/health", async (c) => {
  const env = c.env;

  let db: string = "ok";
  try {
    await env.DB.prepare("SELECT 1 AS one").first();
  } catch {
    db = "error";
  }

  // No R2, ever (Ethan, 22 Sep 2026): photos live in the D1 `photos` table.
  const r2 = "not_used";

  const [text, vision] = await Promise.all([pingModel(env, "text"), pingModel(env, "vision")]);
  const invite = await inviteOnly(env);

  return c.json({
    ok: db === "ok" && text && vision,
    version: VERSION,
    db,
    r2,
    text_model: text ? "online" : "offline",
    vision_model: vision ? "online" : "offline",
    invite_only: invite,
  });
});

/** Plain text. The last line the test suite wrote. No HTML, ever. */
health.get("/status", async (c) => {
  // Read fresh (no 30 s cache) so a finished test run shows at once.
  const row = await c.env.DB.prepare("SELECT value FROM settings WHERE key = 'status_line'").first<{ value: string }>();
  const line = row?.value ?? "no test run yet";
  return c.text(line + "\n");
});
