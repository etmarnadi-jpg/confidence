// FULL-BUILD-SPEC §8.32: Today's focus line under the program line, from
// GET /api/plan/today `focus_label` / `focus_pct`: "Focus · Social Confidence · 85%"
// (upper case through the mono label style). No line when the label is null.
import { clean } from "../text.ts";

export function focusLine(label: string | null | undefined, pct: number | null | undefined): string | null {
  const l = clean(label);
  if (!l) return null;
  return typeof pct === "number" ? `Focus · ${l} · ${Math.round(pct)}%` : `Focus · ${l}`;
}
