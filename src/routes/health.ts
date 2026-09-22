import { Hono } from "hono";
import type { Env } from "../env";
import { VERSION } from "../env";
import { pingModel } from "../lib/llm";
import { getSetting } from "../lib/settings";

export const health = new Hono<{ Bindings: Env }>();

health.get("/api/health", async (c) => {
  const env = c.env;

  let db: string = "ok";
  try {
    await env.DB.prepare("SELECT 1 AS one").first();
  } catch {
    db = "error";
  }

  // R2 is not switched on for this Cloudflare account yet.
  const photos = (env as unknown as { PHOTOS?: R2Bucket }).PHOTOS;
  let r2: string = photos ? "ok" : "not_enabled";
  if (photos) {
    try {
      await photos.head("__health__");
    } catch {
      r2 = "error";
    }
  }

  const [text, vision] = await Promise.all([pingModel(env, "text"), pingModel(env, "vision")]);
  const inviteOnly = (await getSetting(env, "invite_only")) ?? "1";

  return c.json({
    ok: db === "ok" && text && vision,
    version: VERSION,
    db,
    r2,
    text_model: text ? "online" : "offline",
    vision_model: vision ? "online" : "offline",
    invite_only: inviteOnly === "1",
  });
});

/** Plain text. The last line the test suite wrote. No HTML, ever. */
health.get("/status", async (c) => {
  const line = (await getSetting(c.env, "status_line")) ?? "no test run yet";
  return c.text(line + "\n");
});
