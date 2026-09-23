// Pure helpers for the Phase E screens (Coach, scans, voice, chat, Stats), kept out
// of the .tsx files so the unit tests can load them with plain Node.
import { clean, num } from "../text.ts";

/** The local calendar date of an ISO time, "2026-09-23". */
export function localDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-09-21" → "21 Sep" (chart ends). */
export function dayMonth(date: string): string {
  const [, m, d] = date.split("-").map(Number) as [number, number, number];
  return `${d} ${MON[m - 1]}`;
}

/** A scan's result in one short cell (Coach, Recent scans): "7 / 10", "540 kcal", "3 issues". */
export function scanCell(s: { kind: string; result: unknown }): string {
  const r = (s.result ?? {}) as Record<string, unknown>;
  if (s.kind === "physique" && typeof r.overall === "number") return `${r.overall} / 10`;
  if (s.kind === "outfit" && typeof r.score === "number") return `${r.score} / 10`;
  if (s.kind === "food" && typeof r.calories === "number") return `${num(r.calories)} kcal`;
  if (s.kind === "posture" && Array.isArray(r.issues)) return `${r.issues.length} ${r.issues.length === 1 ? "issue" : "issues"}`;
  return "—";
}

/** The Stats Scans table's Score cell (§8.8): score "/ 10", else calories "kcal" for food, else "—". */
export function scoreCell(s: { score: number | null; calories: number | null; kind: string }): string {
  if (s.score !== null && s.score !== undefined) return `${s.score} / 10`;
  if (s.kind === "food" && s.calories !== null && s.calories !== undefined) return `${num(s.calories)} kcal`;
  return "—";
}

/** Posture severity words (§8.4). */
export const SEVERITY: Record<string, string> = { mild: "Low", moderate: "Medium", marked: "High" };

/** Model text for the chat rows: clean() with the markdown marks taken out. */
export function plain(s: string): string {
  return clean(
    s
      .replace(/\*\*(.+?)\*\*/g, "$1")
      .replace(/__(.+?)__/g, "$1")
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/`([^`]*)`/g, "$1")
      .replace(/\*\*/g, ""),
  );
}

/** The transcript cut into pieces, each filler word (whole word, any case) marked. */
export function fillerParts(text: string, fillers: string[]): Array<{ text: string; filler: boolean }> {
  const words = [...new Set(fillers.map((f) => f.trim().toLowerCase()).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!words.length) return [{ text, filler: false }];
  const esc = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`\\b(${esc.join("|")})\\b`, "gi");
  const out: Array<{ text: string; filler: boolean }> = [];
  let at = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > at) out.push({ text: text.slice(at, i), filler: false });
    out.push({ text: m[0], filler: true });
    at = i + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at), filler: false });
  return out;
}
