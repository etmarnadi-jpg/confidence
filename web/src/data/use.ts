// useData: how a screen loads its one data function (FULL-BUILD-SPEC §1.3).
// It honours `?state=` (shows that state instead of loading) and turns an API
// failure into the tile §1.4 asks for. Screens render the result with DataView.
import { useEffect, useRef, useState } from "preact/hooks";
import { failureOf, type Failure } from "../api.ts";
import { forcedState, type ForcedState } from "./mode.ts";

export type Loaded<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "failed"; ui: Failure }
  | { status: "forced"; state: ForcedState };

export function useData<T>(key: string, load: (signal: AbortSignal) => Promise<T>, search: string): { view: Loaded<T>; retry: () => void } {
  const forced = forcedState(search);
  const [view, setView] = useState<Loaded<T>>(forced ? { status: "forced", state: forced } : { status: "loading" });
  const [round, setRound] = useState(0);
  const loader = useRef(load);
  loader.current = load;
  useEffect(() => {
    if (forced) {
      setView({ status: "forced", state: forced });
      return;
    }
    const ctl = new AbortController();
    setView({ status: "loading" });
    loader
      .current(ctl.signal)
      .then((data) => {
        if (!ctl.signal.aborted) setView({ status: "ready", data });
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted || (e as { name?: string })?.name === "AbortError") return;
        setView({ status: "failed", ui: failureOf(e) });
      });
    return () => ctl.abort();
  }, [key, forced, round]);
  return { view, retry: () => setRound((n) => n + 1) };
}
