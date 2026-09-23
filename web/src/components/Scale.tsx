// 6.19 Scale: a row of equal segments in one --t1 strip (like the nav), each 48px
// tall, cond 600 18px. The selected one is green with black text; everything
// below it is --t3 with --text. Ends labelled under the strip in mono 12px.
// Also used for the task sheet's XP 10-50 in steps of 5 (§8.2).
import { cls } from "../lib/cls";
import "./Scale.css";

type Props = { min?: number; max?: number; step?: number; value: number | null; onChange: (v: number) => void; ends?: [string, string]; label: string };

export function Scale({ min = 1, max = 10, step = 1, value, onChange, ends, label }: Props) {
  const vals: number[] = [];
  for (let v = min; v <= max; v += step) vals.push(v);
  return (
    <div class="sc">
      <div class="sc-strip" role="radiogroup" aria-label={label} style={{ gridTemplateColumns: `repeat(${vals.length}, 1fr)` }}>
        {vals.map((v) => (
          <button
            type="button"
            key={v}
            role="radio"
            aria-checked={value === v}
            class={cls(value !== null && v < value && "below", value === v && "on")}
            onClick={() => onChange(v)}
          >
            {v}
          </button>
        ))}
      </div>
      {ends && (
        <div class="sc-ends mono">
          <span>{ends[0]}</span>
          <span>{ends[1]}</span>
        </div>
      )}
    </div>
  );
}
