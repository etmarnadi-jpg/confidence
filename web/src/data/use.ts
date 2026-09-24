// useData: how a screen loads its one data function (FULL-BUILD-SPEC §1.3).
// It honours `?state=` (shows that state instead of loading) and turns an API
// failure into the tile §1.4 asks for. Screens render the result with DataView.
import { useEffect, useRef, useState } from "preact/hooks";
import { failureOf, type Failure } from "../api.ts";
import { forcedState, type ForcedState } from "./mode.ts";
import { onZoneChange, zoneVersionNow } from "./profile.ts";

export type Loaded<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "failed"; ui: Failure }
  | { status: "forced"; state: ForcedState };

/** The count of saved time-zone changes, kept current while `on` (0 when off). */
function useZoneVersion(on: boolean): number {
  const [v, setV] = useState(zoneVersionNow());
  useEffect(() => {
    if (!on) return;
    setV(zoneVersionNow());
    return onZoneChange(() => setV(zoneVersionNow()));
  }, [on]);
  return on ? v : 0;
}

/**
 * `opts.zone`: the data depends on the user's date (Today, Ranks, Train, Focus). When the
 * app saves a new time zone (8.35), it loads again quietly: what is on screen stays until
 * the new answer replaces it, and a failed reload keeps it.
 */
export function useData<T>(key: string, load: (signal: AbortSignal) => Promise<T>, search: string, opts: { zone?: boolean } = {}): { view: Loaded<T>; retry: () => void } {
  const forced = forcedState(search);
  const [view, setView] = useState<Loaded<T>>(forced ? { status: "forced", state: forced } : { status: "loading" });
  const [round, setRound] = useState(0);
  const zone = useZoneVersion(!!opts.zone);
  const lastZone = useRef(zone);
  const loader = useRef(load);
  loader.current = load;
  useEffect(() => {
    if (forced) {
      setView({ status: "forced", state: forced });
      return;
    }
    const quiet = lastZone.current !== zone;
    lastZone.current = zone;
    const ctl = new AbortController();
    if (!quiet) setView({ status: "loading" });
    loader
      .current(ctl.signal)
      .then((data) => {
        if (!ctl.signal.aborted) setView({ status: "ready", data });
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted || (e as { name?: string })?.name === "AbortError") return;
        const failed: Loaded<T> = { status: "failed", ui: failureOf(e) };
        setView((v) => (quiet && v.status === "ready" ? v : failed));
      });
    return () => ctl.abort();
  }, [key, forced, round, zone]);
  return { view, retry: () => setRound((n) => n + 1) };
}
