// The user's units (FULL-BUILD-SPEC §1.15), read once per app load from
// GET /api/profile and kept in memory. Sample mode (`?mock=1`) is metric.
import { api } from "../api.ts";
import type { Units } from "../units.ts";
import { isMock } from "./mode.ts";

let cached: Promise<Units> | null = null;

export function loadUnits(signal?: AbortSignal): Promise<Units> {
  if (isMock()) return Promise.resolve("metric");
  if (!cached) {
    cached = api
      .get<{ profile: { units: Units } }>("/api/profile", { signal, mode: "load" })
      .then((r) => (r.profile.units === "imperial" ? "imperial" : "metric"))
      .catch((e: unknown) => {
        cached = null;
        throw e;
      });
  }
  return cached;
}

/** After Settings changes the units (Phase F). */
export function setUnits(u: Units | null) {
  cached = u ? Promise.resolve(u) : null;
}
