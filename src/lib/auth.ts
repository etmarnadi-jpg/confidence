import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../env";
import { fail } from "./errors";
import { readSession } from "./session";

/** 401 unless a live session is presented (cookie `sid` or Bearer token). */
export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const read = c.get("sessionRead");
  const s = read !== undefined ? read : await readSession(c);
  if (!s) return fail(c, "unauthorized", "Please sign in.");
  c.set("user", s.user);
  c.set("sessionId", s.sessionId);
  c.set("userId", s.user.id);
  await next();
};

/**
 * 403 age_required until the user has confirmed they are 18+.
 * §4.2: every route after §4.3 uses this; profile, export and delete do not.
 */
export const requireAge: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.get("user")?.age_confirmed_at) {
    return fail(c, "age_required", "Please confirm you are 18 or older first.");
  }
  await next();
};
