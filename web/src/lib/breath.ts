// Breathing patterns (10.12) and the clock that runs them: box (in 4, hold 4,
// out 4, hold 4), 4-7-8 (in 4, hold 7, out 8) and coherence (in 5, out 5).
// A session is a whole number of rounds that fits its minutes. On every phase
// change the phone vibrates briefly (navigator.vibrate, only where it exists).
import { useEffect, useRef, useState } from "preact/hooks";
import type { Phase } from "../components/Breathing";
import type { BreathPattern } from "../data/types";

export const PATTERNS: Record<BreathPattern, Array<[Phase, number]>> = {
  box: [
    ["in", 4],
    ["hold-full", 4],
    ["out", 4],
    ["hold-empty", 4],
  ],
  "478": [
    ["in", 4],
    ["hold-full", 7],
    ["out", 8],
  ],
  coherence: [
    ["in", 5],
    ["out", 5],
  ],
};

export function cycleSeconds(p: BreathPattern): number {
  return PATTERNS[p].reduce((s, [, n]) => s + n, 0);
}

/** Rounds in a session of `minutes` (at least one). */
export function roundsFor(p: BreathPattern, minutes: number): number {
  return Math.max(1, Math.round((minutes * 60) / cycleSeconds(p)));
}

export type BreathState = { round: number; phase: Phase; phaseSeconds: number; count: number; phaseIndex: number; done: boolean };

/** Where a session is after `ms`: round (1-based), phase, its length and the seconds left in it. */
export function breathAt(p: BreathPattern, rounds: number, ms: number): BreathState {
  const steps = PATTERNS[p];
  const cyc = cycleSeconds(p);
  const t = Math.max(0, ms / 1000);
  if (t >= rounds * cyc) {
    const [ph, n] = steps[steps.length - 1]!;
    return { round: rounds, phase: ph, phaseSeconds: n, count: 0, phaseIndex: rounds * steps.length, done: true };
  }
  const round = Math.floor(t / cyc);
  let at = t - round * cyc;
  for (let i = 0; i < steps.length; i++) {
    const [ph, n] = steps[i]!;
    if (at < n) return { round: round + 1, phase: ph, phaseSeconds: n, count: Math.ceil(n - at), phaseIndex: round * steps.length + i, done: false };
    at -= n;
  }
  const [ph, n] = steps[steps.length - 1]!;
  return { round: round + 1, phase: ph, phaseSeconds: n, count: 1, phaseIndex: round * steps.length + steps.length - 1, done: false };
}

/** Runs a session while `running`; calls onEnd once when the last round ends. */
export function useBreathClock(p: BreathPattern, rounds: number, running: boolean, onEnd: () => void): BreathState {
  const [state, setState] = useState<BreathState>(() => breathAt(p, rounds, 0));
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    if (!running) {
      setState(breathAt(p, rounds, 0));
      return;
    }
    const start = Date.now();
    let last = -1;
    let ended = false;
    const tick = () => {
      const s = breathAt(p, rounds, Date.now() - start);
      if (s.phaseIndex !== last) {
        if (last >= 0 && !s.done && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(40);
        last = s.phaseIndex;
      }
      setState(s);
      if (s.done && !ended) {
        ended = true;
        end.current();
      }
    };
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [p, rounds, running]);
  return state;
}
