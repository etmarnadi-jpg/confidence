import type { Context } from "hono";

/** Every error code the API can return, with its HTTP status (§2). */
const STATUS = {
  bad_request: 400,
  validation_failed: 400,
  code_wrong: 400,
  code_expired: 400,
  code_used_up: 400,
  bad_photo: 400,
  wrong_photo: 400,
  unsafe_photo: 400,
  unauthorized: 401,
  invalid_login: 401,
  forbidden: 403,
  age_required: 403,
  photos_18: 403,
  link_expired: 403,
  bad_link: 403,
  not_found: 404,
  conflict: 409,
  no_freeze_left: 409,
  nothing_to_freeze: 409,
  username_taken: 409,
  photo_limit: 409,
  photo_too_large: 413,
  rate_limited: 429,
  email_day_limit: 429,
  code_locked: 429,
  limit_reached: 429,
  busy: 429,
  server_error: 500,
  email_failed: 503,
  coach_offline: 503,
  coach_bad_output: 503,
} as const;

export type ErrorCode = keyof typeof STATUS;

export function fail(c: Context, code: ErrorCode, message: string, extra?: Record<string, unknown>) {
  return c.json({ error: { code, message, ...(extra ?? {}) } }, STATUS[code]);
}

/** Thrown from helpers; turned into the §2 shape by the app's onError. */
export class ApiError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}
