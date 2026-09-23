// Data for Ranks `/app/ranks` (10.6, §8.12, §8.23): GET /api/xp, GET /api/badges,
// GET /api/streak, GET /api/streak/calendar?month= (R3); POST /api/streak/freeze.
import { api } from "../api.ts";
import * as sample from "../mock.ts";
import { isMock } from "./mode.ts";
import type { Badges, CalendarMonth, Streak, Xp } from "./types.ts";

export type RanksData = { xp: Xp; badges: Badges; streak: Streak; calendar: CalendarMonth; today: string };

/** The browser's local date as YYYY-MM-DD (the profile time zone is set from it at sign-up). */
export function localToday(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
let mockStreak: Streak | null = null;
const mockFrozen = new Set<string>();

export function todayNow(): string {
  return isMock() ? sample.MOCK_TODAY : localToday();
}

export async function loadCalendar(month: string, signal?: AbortSignal): Promise<CalendarMonth> {
  if (isMock()) {
    const c = sample.calendarFor(month, sample.MOCK_TODAY) as CalendarMonth;
    c.days = c.days.map((d) => (mockFrozen.has(d.date) ? { ...d, frozen: true } : d));
    return c;
  }
  return api.get<CalendarMonth>(`/api/streak/calendar?month=${month}`, { signal, mode: "load" });
}

export async function loadRanks(signal: AbortSignal): Promise<RanksData> {
  const today = todayNow();
  const month = today.slice(0, 7);
  if (isMock()) {
    mockStreak ??= clone(sample.streak);
    return { xp: sample.xpFor(2340), badges: clone(sample.badges), streak: clone(mockStreak), calendar: await loadCalendar(month), today };
  }
  const [xp, badges, streak, calendar] = await Promise.all([
    api.get<Xp>("/api/xp", { signal, mode: "load" }),
    api.get<Badges>("/api/badges", { signal, mode: "load" }),
    api.get<Streak>("/api/streak", { signal, mode: "load" }),
    api.get<CalendarMonth>(`/api/streak/calendar?month=${month}`, { signal, mode: "load" }),
  ]);
  return { xp, badges, streak, calendar, today };
}

export async function freezeYesterday(): Promise<Streak & { frozen_date: string }> {
  if (!isMock()) return api.post("/api/streak/freeze", undefined, { mode: "action" });
  mockStreak ??= clone(sample.streak);
  const [y, m, d] = sample.MOCK_TODAY.split("-").map(Number) as [number, number, number];
  const yest = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
  mockFrozen.add(yest);
  mockStreak = { ...mockStreak, freeze_available: false, freezes_used: mockStreak.freezes_used + 1, last_active_date: yest };
  return { ...clone(mockStreak), frozen_date: yest };
}

/** "2026-09" + n months → "2026-10". */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
