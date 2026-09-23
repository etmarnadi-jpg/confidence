// 6.19 Number stepper (gym days, sleep hours, focus daily goal): minus and plus
// Secondary buttons, 44x44, each side of a Stat number.
import "./Button.css";
import "./Stepper.css";

type Props = { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; label: string; unit?: string };

export function Stepper({ value, min, max, step = 1, onChange, label, unit }: Props) {
  return (
    <div class="stp" role="group" aria-label={label}>
      <button type="button" class="btn s sq" aria-label={`${label}: less`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        {"−"}
      </button>
      <output class="stat" aria-live="polite">
        {value}
        {unit && <small class="mono"> {unit}</small>}
      </output>
      <button type="button" class="btn s sq" aria-label={`${label}: more`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        +
      </button>
    </div>
  );
}
