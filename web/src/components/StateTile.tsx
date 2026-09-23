// 6.24 State tiles, six of them (FULL-BUILD-SPEC §8.6): Loading, Empty, Error,
// Limit reached, Coach offline, Offline. Each is one tile in the place where the
// data would be. The Limit tile's sentence follows the 429's `metric` (§8.19).
import type { ComponentChildren, JSX } from "preact";
import { cls } from "../lib/cls";
import { Button } from "./Button";
import "./StateTile.css";

export type StateKind = "loading" | "empty" | "error" | "limit" | "coach" | "offline";

export const LIMIT_SENTENCE: Record<string, string> = {
  scan: "Scans reset at midnight.",
  chat: "Messages reset at midnight.",
  voice: "Voice sessions reset at midnight.",
  recipe: "Recipes reset at midnight.",
  plan_regen: "Plan changes reset at midnight.",
};

/** A --t2 block where text or a number will go; pulses unless reduced motion. */
export function Sk({ w = "100%", h = 14, style }: { w?: string; h?: number; style?: JSX.CSSProperties }) {
  return <span class="sk" style={{ width: w, height: `${h}px`, ...style }} />;
}

type Props = {
  kind: StateKind;
  /** Empty: mono label, one H2-sized line, one sentence, one button. */
  empty?: { label: string; title: string; text: string; action?: ComponentChildren };
  /** Limit: from the 429 body. */
  limit?: { metric: string; limit: number };
  /** Error: the sentence to show (defaults to the design spec's). */
  text?: string;
  onRetry?: () => void;
  /** Loading: the real layout's blocks; a default set when omitted. */
  skeleton?: ComponentChildren;
  class?: string;
};

export function StateTile({ kind, empty, limit, text, onRetry, skeleton, class: c }: Props) {
  const retry = onRetry ? (
    <div class="st-act">
      <Button kind="s" onClick={onRetry}>
        Try again
      </Button>
    </div>
  ) : null;
  if (kind === "loading") {
    return (
      <div class={cls("tile", "pd", "st", "loading", c)} aria-busy="true" aria-label="Loading">
        {skeleton ?? (
          <div class="sk-set">
            <Sk w="120px" h={12} />
            <Sk w="60%" h={36} />
            <Sk w="90%" />
            <Sk w="75%" />
          </div>
        )}
      </div>
    );
  }
  if (kind === "empty" && empty) {
    return (
      <div class={cls("tile", "pd", "st", c)}>
        <p class="mono">{empty.label}</p>
        <p class="h2 st-line">{empty.title}</p>
        <p class="muted">{empty.text}</p>
        {empty.action && <div class="st-act">{empty.action}</div>}
      </div>
    );
  }
  if (kind === "limit") {
    const n = limit?.limit ?? 0;
    return (
      <div class={cls("tile", "pd", "st", c)} role="status">
        <p class="mono">Daily limit</p>
        <p class="stat-s st-num">
          {n} of {n}
        </p>
        {LIMIT_SENTENCE[limit?.metric ?? ""] && <p class="muted">{LIMIT_SENTENCE[limit?.metric ?? ""]}</p>}
      </div>
    );
  }
  if (kind === "coach") {
    return (
      <div class={cls("tile", "pd", "st", c)} role="status">
        <p class="mono">Coach offline</p>
        <p class="muted st-text">The coach is resting. Everything else works.</p>
        {retry}
      </div>
    );
  }
  if (kind === "offline") {
    return (
      <div class={cls("tile", "pd", "st", c)} role="status">
        <p class="mono">Offline</p>
        <p class="muted st-text">Connect to the internet to load this.</p>
        {retry}
      </div>
    );
  }
  return (
    <div class={cls("tile", "pd", "st", c)} role="alert">
      <p class="mono">Did not load</p>
      <p class="muted st-text">{text ?? "That did not load. Your data is safe."}</p>
      {retry}
    </div>
  );
}
