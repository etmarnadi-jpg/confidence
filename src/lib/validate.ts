import type { Context } from "hono";
import { z, type ZodTypeAny } from "zod";
import { isDate } from "./dates";
import { ApiError } from "./errors";

/** Parse the JSON body with a zod schema, or throw a 400 in the §2 shape. */
export async function body<S extends ZodTypeAny>(c: Context, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new ApiError("validation_failed", "The body must be JSON.");
  }
  return check(schema, raw);
}

export function check<S extends ZodTypeAny>(schema: S, raw: unknown): z.infer<S> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const where = first?.path.length ? `${first.path.join(".")}: ` : "";
    throw new ApiError("validation_failed", `${where}${first?.message ?? "Invalid request."}`, {
      fields: parsed.error.issues.map((i) => i.path.join(".")).filter(Boolean),
    });
  }
  return parsed.data;
}

/**
 * Parse the query string with a zod schema, or throw a 400 in the §2 shape.
 * Not strict: an unknown parameter (a cache-buster) is ignored, not refused.
 */
export function query<S extends ZodTypeAny>(c: Context, schema: S): z.infer<S> {
  return check(schema, c.req.query());
}

const ULID_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/** Query pieces shared by the list routes (all optional strings in, typed values out). */
export const q = {
  /** ?limit=1..max, default `def`. */
  limit: (def: number, max: number) =>
    z
      .string()
      .optional()
      .transform((s) => (s === undefined || s === "" ? def : Number(s)))
      .refine((n) => Number.isInteger(n) && n >= 1 && n <= max, `limit must be 1–${max}.`),
  /** ?cursor=<id> from a previous page's next_cursor. */
  cursor: () => z.string().regex(ULID_RE, "Bad cursor.").optional(),
  /** ?date=YYYY-MM-DD (a real calendar date). */
  date: (message = "Use a date like 2026-09-21.") =>
    z
      .string()
      .refine(isDate, message)
      .optional(),
};
