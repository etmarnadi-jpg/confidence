// 6.19 Choice tiles: full-width --t1 tiles, 56px min height, cond 700 22px
// uppercase on the left, a mono 12px index on the right (A, B...). Selected:
// --accbg with a green index. `multi` lets several be picked ("Pick any").
// `cols` puts them side by side (the task sheet's slot choice); on phones
// (560px and under) they stack so the names fit.
import { cls } from "../lib/cls";
import "./Choice.css";

type Opt = { value: string; label: string };
type Props = { options: Opt[]; value: string | string[] | null; onChange: (v: string) => void; multi?: boolean; cols?: number; label: string };

export function ChoiceTiles({ options, value, onChange, multi, cols, label }: Props) {
  const on = (v: string) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <div class={cls("chs", cols && "cols")} role={multi ? "group" : "radiogroup"} aria-label={label} style={cols ? { "--cols": String(cols) } : undefined}>
      {options.map((o, i) => (
        <button
          type="button"
          key={o.value}
          class={cls("tile", "ch", on(o.value) && "on")}
          role={multi ? undefined : "radio"}
          aria-checked={multi ? undefined : on(o.value)}
          aria-pressed={multi ? on(o.value) : undefined}
          onClick={() => onChange(o.value)}
        >
          <span>{o.label}</span>
          <span class="ix">{String.fromCharCode(65 + i)}</span>
        </button>
      ))}
    </div>
  );
}
