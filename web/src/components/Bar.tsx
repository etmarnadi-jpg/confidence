// The bar used by pillars (8px), the XP line (10px), progress lines and timers:
// a --t3 track with a fill from the left. `pct` 0-100; null draws an empty track.
// Fills from 0 once when first shown (600 ms), unless `still` (the look file's
// marketing page has no motion) or the user asks for reduced motion.
import { cls } from "../lib/cls";
import "./Bar.css";

type Props = { pct: number | null; tone?: "text" | "acc"; h?: 6 | 8 | 10; still?: boolean; class?: string };

export function Bar({ pct, tone = "text", h = 8, still, class: c }: Props) {
  const w = pct === null || !Number.isFinite(pct) ? 0 : Math.max(0, Math.min(100, pct));
  return (
    <span class={cls("bar", h === 10 && "h10", h === 6 && "h6", c)}>
      {w > 0 && <i class={cls(tone === "acc" && "acc", !still && "grow")} style={{ width: `${Math.round(w * 10) / 10}%` }} />}
    </span>
  );
}
