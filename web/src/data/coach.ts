// Data for Coach `/app/coach` (10.13, §8.13) and the four scan screens
// `/app/coach/physique|food|posture|outfit` (10.14, §8.3, §8.4).
// Reads: GET /api/usage, GET /api/coach/scans?limit=10, GET /api/coach/scans/:id.
// Writes: POST /api/coach/scan/<kind> (with `save`), DELETE /api/coach/scans/:id,
// POST /api/meals { scan_id } (food).
import { api } from "../api.ts";
import * as sample from "../mock.ts";
import { isMock } from "./mode.ts";
import type { Scan, ScanAnswer, ScanKind, ScanResult, Usage } from "./types.ts";

export type CoachData = { usage: Usage; scans: Scan[] };

/** The per-tool refusal sentences for 400 wrong_photo (§8.4). */
export const REFUSAL: Record<ScanKind, string> = {
  physique: "That photo does not look like a person. Try a clear full-body photo.",
  food: "That photo does not look like food.",
  posture: "That photo does not look like a side view of a person.",
  outfit: "That photo does not look like an outfit.",
};

// ------------------------------------------------------------------ mock store

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
let mockScans: Scan[] | null = null;
let mockUsage: Usage | null = null;
let seq = 0;

function ms() {
  if (!mockScans) mockScans = clone(sample.scans.items) as Scan[];
  if (!mockUsage) mockUsage = clone(sample.usage) as Usage;
  return { scans: mockScans, usage: mockUsage };
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      rej(new DOMException("Aborted", "AbortError"));
    });
  });

// ------------------------------------------------------------------ Coach screen

export async function loadCoach(signal: AbortSignal): Promise<CoachData> {
  if (isMock()) return clone(ms());
  const o = { signal, mode: "load" as const };
  const [usage, scans] = await Promise.all([api.get<Usage>("/api/usage", o), api.get<{ items: Scan[] }>("/api/coach/scans?limit=10", o)]);
  return { usage, scans: scans.items };
}

// ------------------------------------------------------------------ scans

export type ScanInput = {
  /** base64 JPEG (resized in the browser, §1.6). */
  front?: string;
  side?: string;
  image?: string;
  text?: string;
  occasion?: string;
  save: boolean;
};

function bodyFor(kind: ScanKind, i: ScanInput): Record<string, unknown> {
  if (kind === "physique") return { front: i.front, ...(i.side ? { side: i.side } : {}), save: i.save };
  if (kind === "posture") return { side: i.side, save: i.save };
  if (kind === "outfit") return { image: i.image, occasion: i.occasion, save: i.save };
  return { ...(i.image ? { image: i.image } : {}), ...(i.text ? { text: i.text } : {}), save: i.save };
}

function toScan(a: ScanAnswer, inputText: string | null): Scan {
  return { id: a.scan_id, kind: a.kind, created_at: new Date().toISOString(), saved: a.saved, input_text: inputText, summary: a.summary, result: a.result, photos: a.photos ?? [] };
}

/**
 * POST /api/coach/scan/<kind>. A 429 busy is retried (the button reads WAITING
 * through `onWait`); a 503 coach_offline once after 5 s (§1.4). A 400
 * wrong_photo maps to the per-tool refusal sentence.
 */
export async function runScan(kind: ScanKind, input: ScanInput, o: { signal?: AbortSignal; onWait?: (w: boolean) => void } = {}): Promise<Scan> {
  const text = kind === "food" && input.text && !input.image ? input.text : null;
  if (!isMock()) {
    const a = await api.post<ScanAnswer>(`/api/coach/scan/${kind}`, bodyFor(kind, input), { mode: "action", wrongPhoto: REFUSAL[kind], signal: o.signal, onWait: o.onWait });
    return toScan(a, text);
  }
  await wait(1200, o.signal);
  const photo = input.front ?? input.side ?? input.image;
  const result = clone(sample.scanResults[kind]) as ScanResult;
  if (kind === "outfit" && input.occasion) (result as { occasion?: string }).occasion = input.occasion;
  const s: Scan = {
    id: `s-new${++seq}`,
    kind,
    created_at: new Date().toISOString(),
    saved: input.save,
    input_text: text,
    summary: "",
    result,
    photos: input.save && photo ? [{ id: `p-new${seq}`, url: `data:image/jpeg;base64,${photo}` }] : [],
  };
  ms().scans.unshift(clone(s));
  ms().usage.usage.scan.used += 1;
  ms().usage.usage.scan.left = Math.max(0, ms().usage.usage.scan.left - 1);
  return s;
}

/** GET /api/coach/scans/:id (a past scan opened from Coach or Stats). */
export async function loadScan(id: string, signal: AbortSignal): Promise<Scan> {
  if (!isMock()) return (await api.get<{ scan: Scan }>(`/api/coach/scans/${encodeURIComponent(id)}`, { signal, mode: "load" })).scan;
  const s = ms().scans.find((x) => x.id === id);
  if (!s) throw new Error("not found");
  return clone(s);
}

export async function deleteScan(id: string): Promise<void> {
  if (!isMock()) {
    await api.del(`/api/coach/scans/${encodeURIComponent(id)}`, { mode: "action" });
    return;
  }
  const list = ms().scans;
  const at = list.findIndex((x) => x.id === id);
  if (at >= 0) list.splice(at, 1);
}

/** POST /api/meals { scan_id }: the food scan's numbers become a meal today. */
export async function logMeal(scanId: string): Promise<{ calories: number }> {
  if (!isMock()) {
    const r = await api.post<{ meal: { calories: number } }>("/api/meals", { scan_id: scanId }, { mode: "action" });
    return { calories: r.meal.calories };
  }
  const s = ms().scans.find((x) => x.id === scanId);
  return { calories: s && "calories" in s.result ? (s.result as { calories: number }).calories : 0 };
}
