// A segmented choice strip in the 6.3 nav look, full width, equal segments:
// the 25 / 50 / 90 MIN strip (10.10), LOSE / KEEP / GAIN (10.17), KG / LB
// (10.22), FRIENDS / TOP 100 (10.20), the breathing pattern and length (10.12).
// Current: --text on --t3; others --muted.
import { cls } from "../lib/cls";
import "./Strip.css";

type Props = { options: Array<{ value: string; label: string }>; value: string; onChange: (v: string) => void; label: string };

export function Strip({ options, value, onChange, label }: Props) {
  return (
    <div class="strip" role="radiogroup" aria-label={label} style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map((o) => (
        <button type="button" key={o.value} role="radio" aria-checked={value === o.value} class={cls(value === o.value && "on")} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
