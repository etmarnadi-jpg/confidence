import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../env";
import { ApiError, fail } from "./errors";
import { ageBandOf } from "./users";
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
 * 403 age_required until the user has given their age band (13 to 17, or 18 or older).
 * §4.2: every route after §4.3 uses this; profile, export and delete do not.
 */
export const requireAge: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.get("user")?.age_confirmed_at) {
    return fail(c, "age_required", "Please tell us how old you are first.");
  }
  await next();
};

/**
 * Final fixes 2/5 (Ethan, 27 Sep 2026): for 13 to 17, every photo of the person is off
 * (the physique scan and body-fat range, the posture scan, rate my outfit, progress photos).
 * Food and ingredient photos stay on. Throws 403 photos_18.
 */
export function refusePersonPhotosUnder18(user: Parameters<typeof ageBandOf>[0] | undefined): void {
  if (user && ageBandOf(user) === "13_17") throw new ApiError("photos_18", "Photo scans of you open at 18.");
}
