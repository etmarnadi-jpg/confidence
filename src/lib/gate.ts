import type { Hono } from "hono";
import type { AppEnv } from "../env";
import { requireAge, requireAuth } from "./auth";

/** Session + 18+ confirmed on each path and everything under it (§4.2: every route after §4.3). */
export function gate(app: Hono<AppEnv>, ...paths: string[]) {
  for (const p of paths) {
    app.use(p, requireAuth, requireAge);
    app.use(`${p}/*`, requireAuth, requireAge);
  }
}
