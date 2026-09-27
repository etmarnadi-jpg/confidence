// The user's profile, read once per app load from GET /api/profile and kept in
// memory: its units (FULL-BUILD-SPEC §1.15) and its mute switch (§1.10, the
// sounds). Settings (10.22) writes it back with PATCH /api/profile and replaces
// the kept copy. Sample mode (`?mock=1`) reads and changes a copy of src/mock.ts.
import { forgetAgeBand } from "./age.ts";
import { api } from "../api.ts";
import { setMuted } from "../lib/sound.ts";
import * as sample from "../mock.ts";
import type { Units } from "../units.ts";
import { isMock } from "./mode.ts";
import type { FullProfile } from "./types.ts";

let cached: Promise<FullProfile> | null = null;
let mockProfile: FullProfile | null = null;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Sample mode's profile (one copy for the visit, changed by Settings). */
export function mockProfileStore(): FullProfile {
  if (!mockProfile) mockProfile = clone(sample.me.profile) as FullProfile;
  return mockProfile;
}

export function loadProfile(signal?: AbortSignal): Promise<FullProfile> {
  if (isMock()) return Promise.resolve(clone(mockProfileStore()));
  if (!cached) {
    cached = api
      .get<{ profile: FullProfile }>("/api/profile", { signal, mode: "load" })
      .then((r) => {
        setMuted(!!r.profile.muted);
        syncZone(r.profile);
        return r.profile;
      })
      .catch((e: unknown) => {
        cached = null;
        throw e;
      });
  }
  return cached;
}

export function loadUnits(signal?: AbortSignal): Promise<Units> {
  if (isMock()) return Promise.resolve(mockProfileStore().units === "imperial" ? "imperial" : "metric");
  return loadProfile(signal).then((p) => (p.units === "imperial" ? "imperial" : "metric"));
}

/** After Settings saved the profile: keep the new copy (units, mute). */
export function setProfile(p: FullProfile) {
  setMuted(!!p.muted);
  if (isMock()) {
    mockProfile = clone(p);
    return;
  }
  cached = Promise.resolve(p);
}

/** The browser's IANA time zone ("America/Los_Angeles"), or null. */
export function browserZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/**
 * 8.35 (BH-21): once per app load, when this browser's time zone differs from the
 * profile's, it is sent silently (PATCH /api/profile { timezone }): someone who
 * moved gets their reminders, streak days and "today" in the new zone.
 */
export function syncZone(p: FullProfile, zone: string | null = browserZone(), patch = (tz: string) => api.patch<{ profile: FullProfile }>("/api/profile", { timezone: tz }, { mode: "probe" })) {
  if (!zone || zone === p.timezone) return null;
  return patch(zone)
    .then((r) => {
      p.timezone = r?.profile?.timezone ?? zone;
      zoneChanged();
    })
    .catch(() => undefined);
}

// After the silent sync the user's "today" may be another date: the data views that
// depend on it (Today, Ranks, Train, Focus; useData with { zone: true }) load again.
let zoneVersion = 0;
const zoneListeners = new Set<() => void>();

/** How many time-zone changes this app load has saved (0 at first). */
export function zoneVersionNow(): number {
  return zoneVersion;
}

/** Calls `fn` after each saved time-zone change; returns the unsubscribe. */
export function onZoneChange(fn: () => void): () => void {
  zoneListeners.add(fn);
  return () => zoneListeners.delete(fn);
}

function zoneChanged() {
  zoneVersion++;
  for (const fn of [...zoneListeners]) fn();
}

/** Forget the kept copy (sign-out, account deleted). */
export function forgetProfile() {
  cached = null;
  forgetAgeBand();
}

/** Reads the mute switch once so the sounds know it (called by the app shell). */
export function primeProfile() {
  if (isMock()) {
    setMuted(!!mockProfileStore().muted);
    return;
  }
  loadProfile().catch(() => undefined);
}
