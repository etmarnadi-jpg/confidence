// Final fixes 2/5 (Ethan, 27 Sep 2026): the signed-in account's age band, read once per
// visit from GET /api/auth/me. For 13 to 17 every photo of the person is off (physique,
// posture, outfit, progress photos); the screens hide them with one line, PHOTOS_18.
// The server refuses them too (403 photos_18). Forgotten with the profile (another account).
import { useEffect, useState } from "preact/hooks";
import { api } from "../api.ts";
import { isMock } from "./mode.ts";
import type { Me } from "./types.ts";

export const PHOTOS_18 = "Photo scans of you open at 18.";
/** The Coach tools that take a photo of the person. */
export const PERSON_PHOTO_PATHS = new Set(["/app/coach/physique", "/app/coach/posture", "/app/coach/outfit"]);

let band: Promise<string | null> | null = null;

function loadBand(): Promise<string | null> {
  if (isMock()) {
    // The sample can show the 13 to 17 look with ?age=13_17 (the dev pages and e2e).
    const q = typeof location === "undefined" ? "" : location.search;
    return Promise.resolve(/[?&]age=13_17\b/.test(q) ? "13_17" : "18_plus");
  }
  band ??= api
    .get<Me>("/api/auth/me", { mode: "probe" })
    .then((me) => me.user.age_band ?? null)
    .catch(() => {
      band = null;
      return null;
    });
  return band;
}

export function forgetAgeBand() {
  band = null;
}

/** True when this account is 13 to 17 (photos of the person are off). False until known. */
export function usePhotosOff(): boolean {
  const [off, setOff] = useState(false);
  useEffect(() => {
    let live = true;
    void loadBand().then((b) => live && setOff(b === "13_17"));
    return () => {
      live = false;
    };
  }, []);
  return off;
}
