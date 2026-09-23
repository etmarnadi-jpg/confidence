// Data for Stats `/app/stats` (10.18, §8.8).
// Reads: GET /api/stats/overview, GET /api/xp (the XP total), GET /api/workouts/stats
// (weekly volume), and the user's units (§1.15).
import { api } from "../api.ts";
import * as sample from "../mock.ts";
import type { Units } from "../units.ts";
import { isMock } from "./mode.ts";
import { loadUnits } from "./profile.ts";
import type { StatsOverview, WorkoutStats, XpInfo } from "./types.ts";

export type StatsData = { overview: StatsOverview; xp: XpInfo; workouts: WorkoutStats; units: Units };

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export async function loadStats(signal: AbortSignal): Promise<StatsData> {
  if (isMock()) {
    return { overview: clone(sample.statsOverview) as StatsOverview, xp: sample.xpFor(2340) as XpInfo, workouts: clone(sample.workoutStats) as WorkoutStats, units: "metric" };
  }
  const o = { signal, mode: "load" as const };
  const [overview, xp, workouts, units] = await Promise.all([
    api.get<StatsOverview>("/api/stats/overview", o),
    api.get<XpInfo>("/api/xp", o),
    api.get<WorkoutStats>("/api/workouts/stats", o),
    loadUnits(signal),
  ]);
  return { overview, xp, workouts, units };
}
