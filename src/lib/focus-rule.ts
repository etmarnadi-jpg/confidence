// §4.10 focus rules. Pure module (no imports) so the unit tests can load it.

export const FOCUS_LENGTHS = [25, 50, 90] as const;
/** Heartbeats come every 30 s; a longer gap (tab asleep, phone locked) counts at most this much. */
export const HEARTBEAT_CAP_S = 60;
/** Finish rule: visible ≥ 90 % and elapsed ≥ length − 60 s. */
export const MIN_VISIBLE_PCT = 90;
export const FINISH_GRACE_S = 60;
export const BREAK_WINDOW_MIN = 15;
/** A running session this long past its length is closed as failed when a new one starts. */
export const STALE_AFTER_S = 60 * 60;

/** Seconds a heartbeat may add: time since the last one (or the start), 0..60. */
export function heartbeatDelta(lastMs: number, nowMs: number): number {
  return Math.max(0, Math.min(HEARTBEAT_CAP_S, Math.floor((nowMs - lastMs) / 1000)));
}

/** Visible seconds after a heartbeat: never more than the time elapsed. */
export function addVisible(visibleS: number, delta: number, visible: boolean, elapsedS: number): number {
  return Math.min(Math.max(0, elapsedS), visibleS + (visible ? delta : 0));
}

/** Visible share of the elapsed time (capped at the session length), 0..100, rounded down. */
export function visiblePct(lengthMin: number, elapsedS: number, visibleS: number): number {
  const base = Math.min(Math.max(0, elapsedS), lengthMin * 60);
  if (base <= 0) return 0;
  return Math.min(100, Math.floor((visibleS / base) * 100));
}

export function focusOutcome(lengthMin: number, elapsedS: number, visibleS: number): { status: "done" | "failed"; visible_pct: number; reason: string | null } {
  const pct = visiblePct(lengthMin, elapsedS, visibleS);
  if (elapsedS < lengthMin * 60 - FINISH_GRACE_S) return { status: "failed", visible_pct: pct, reason: "too_short" };
  if (pct < MIN_VISIBLE_PCT) return { status: "failed", visible_pct: pct, reason: "not_visible" };
  return { status: "done", visible_pct: pct, reason: null };
}
