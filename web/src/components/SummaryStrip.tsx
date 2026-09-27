// 6.14 Summary strip: inside a table tile, 8px under the table, --accbg, mono
// 600 13px green with the first span in --text. "4 of 9 done · 44% | 70 / 155 XP" (fix round 1, R1-20: the % is of tasks).
import type { ComponentChildren } from "preact";
import "./SummaryStrip.css";

export function SummaryStrip({ left, right }: { left: ComponentChildren; right: ComponentChildren }) {
  return (
    <div class="sum" aria-live="polite">
      <span>{left}</span>
      <span>{right}</span>
    </div>
  );
}
