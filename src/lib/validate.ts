import type { Context } from "hono";
import type { ZodTypeAny, z } from "zod";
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
