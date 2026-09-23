// Data for /terms and /privacy (design spec 10.24, FULL-BUILD-SPEC §8.14):
// GET /api/legal/terms|privacy → { title, updated, markdown }.
import { api } from "../api.ts";
import { legal as sample } from "../mock.ts";
import { isMock } from "./mode.ts";

export type Legal = { title: string; updated: string | null; markdown: string };
export type LegalPage = "terms" | "privacy";

export function loadLegal(page: LegalPage, signal: AbortSignal): Promise<Legal> {
  if (isMock()) return Promise.resolve(sample[page]);
  return api.get<Legal>(`/api/legal/${page}`, { signal, mode: "load" });
}

/** "2026-09-22" → "Updated 22 Sep 2026" (shown in capitals by the mono style). */
export function updatedLine(date: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? "");
  if (!m) return "Updated —";
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m[2]) - 1];
  return `Updated ${Number(m[3])} ${mon} ${m[1]}`;
}
