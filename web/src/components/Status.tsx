// 6.13 Status text: mono 500 12px, text only, never a pill. The words and their
// tones: Done, Now, Best, Won green; Open, Skipped, Locked faint; Lost muted.
// (Focus results, R4: "Left early" muted, per design spec 10.10.)
import "./Status.css";

export type StatusWord = "Done" | "Open" | "Skipped" | "Now" | "Locked" | "Best" | "Won" | "Lost" | "Left early" | "Break" | "Running";

const TONE: Record<StatusWord, "ok" | "op" | "mu"> = {
  Done: "ok",
  Now: "ok",
  Best: "ok",
  Won: "ok",
  Open: "op",
  Skipped: "op",
  Locked: "op",
  Lost: "mu",
  "Left early": "mu",
  Break: "mu",
  Running: "mu",
};

/** The class for a table cell holding a status word (look file: `<td class="ok">`). */
export function statusClass(word: StatusWord): string {
  return TONE[word];
}

export function Status({ word }: { word: StatusWord }) {
  return <span class={TONE[word]}>{word}</span>;
}
