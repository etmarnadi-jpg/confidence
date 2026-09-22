// Shared bits of the Phase 3 prompts. Pure module (zod only) so the unit tests
// and ops/tune-scans.ts can load it with plain Node.
import { z } from "zod";

/** §5.3: on every scan result. Set by code, never left to the model. */
export const DISCLAIMER = "AI guess, not medical advice.";

/**
 * Pre-filled thinking for gpt-oss (TextCall.prefill_reasoning): a last assistant
 * turn with this reasoning makes the 20b write the JSON at once instead of
 * thinking for hundreds of tokens on the shared server.
 */
export const PREFILL = "Simple. Write it now.";

/** Trims and cuts a model string to `max` characters at a word boundary. */
export function clip(s: string, max = 300): string {
  // Also drops JSON debris a small model sometimes leaves at the end of a string (`.”],"`).
  const t = s.replace(/\s+/g, " ").trim().replace(/\s*["”]?\s*\]+\s*,?\s*"?$/, "").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[,;:\s]+$/, "") + "…";
}

export const text = (max = 2000) => z.string().trim().min(1).max(max);

/** JSON-schema helpers (the subset llama-server turns into a grammar). */
export const js = {
  str: () => ({ type: "string" }),
  int: (minimum: number, maximum: number) => ({ type: "integer", minimum, maximum }),
  num: (minimum: number, maximum: number) => ({ type: "number", minimum, maximum }),
  arr: (items: unknown, minItems: number, maxItems: number) => ({ type: "array", items, minItems, maxItems }),
  obj: (properties: Record<string, unknown>) => ({
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  }),
  enumOf: (values: readonly string[]) => ({ type: "string", enum: [...values] }),
};

/** Few-shot block appended to a system prompt: example outputs only (no photos). */
export function examplesBlock(examples: unknown[]): string {
  return `\n\nExample outputs (for format and tone only; every photo is different):\n${examples.map((e, i) => `Example ${i + 1}: ${JSON.stringify(e)}`).join("\n")}`;
}

export const round1 = (n: number) => Math.round(n * 10) / 10;
