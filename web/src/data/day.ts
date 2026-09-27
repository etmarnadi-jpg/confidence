// Calendar K: one day of the day row on Today (CALENDAR-SPEC-2026-09-26 section 2).
// Reads GET /api/plan/day?date= (read only: past days are the record, future days only
// planned). `?mock=1` reads src/mock.ts planDayFor instead.
import { api } from "../api.ts";
import * as sample from "../mock.ts";
import { isMock } from "./mode.ts";
import type { PlanDay } from "./types.ts";

export async function loadDay(date: string, signal?: AbortSignal): Promise<PlanDay> {
  if (isMock()) return JSON.parse(JSON.stringify(sample.planDayFor(date))) as PlanDay;
  return api.get<PlanDay>(`/api/plan/day?date=${encodeURIComponent(date)}`, { signal, mode: "action" });
}
