// The §1.4 waits, in one place (BH-16):
// - 429 `rate_limited`: the note line says "Slow down. Try again in N seconds." and
//   the actions stay off for N seconds, then come back by themselves. api.ts keeps
//   the wait (any call that got one starts it); `useWait().waiting` reads it, and
//   screens add it to their action buttons' `disabled`.
// - 429 `busy`: api.ts retries after `retry_after_seconds`; while it waits, the
//   button reads "WAITING" (`busyLabel` makes the onWait for that).
import { useEffect, useState } from "preact/hooks";
import { failureOf, onRateWait, rateWaitUntil, startRateWait, type Failure } from "../api.ts";

/** How long a failure keeps the actions off, in ms (0: it does not). */
export function waitMs(ui: Failure): number {
  return ui.kind === "note" && ui.retryAfter ? ui.retryAfter * 1000 : 0;
}

export function useWait(): { waiting: boolean; hold: (e: unknown) => boolean } {
  const [, redraw] = useState(0);
  useEffect(() => onRateWait(() => redraw((n) => n + 1)), []);
  const until = rateWaitUntil();
  const waiting = until > Date.now();
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => redraw((n) => n + 1), Math.max(0, until - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [until, waiting]);
  /** For a failure that did not come through api.ts (already counted otherwise). */
  const hold = (e: unknown) => {
    const ui = e && typeof e === "object" && "kind" in e && !(e instanceof Error) ? (e as Failure) : failureOf(e);
    const ms = waitMs(ui);
    if (ms && rateWaitUntil() < Date.now() + ms - 1000) startRateWait(ms / 1000);
    return ms > 0;
  };
  return { waiting, hold };
}

/** The onWait for a model call: the button reads "Waiting" while a 429 busy retry waits, else `label`. */
export function busyLabel(set: (label: string) => void, label: string): (waiting: boolean) => void {
  return (waiting) => set(waiting ? "Waiting" : label);
}
