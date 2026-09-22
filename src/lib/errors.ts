import type { Context } from "hono";

export type ErrorCode =
  | "bad_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "rate_limited"
  | "coach_offline"
  | "coach_bad_output"
  | "busy"
  | "server_error";

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  rate_limited: 429,
  coach_offline: 503,
  coach_bad_output: 503,
  busy: 429,
  server_error: 500,
};

export function fail(c: Context, code: ErrorCode, message: string, extra?: Record<string, unknown>) {
  return c.json({ error: { code, message, ...(extra ?? {}) } }, STATUS[code] as 400);
}
