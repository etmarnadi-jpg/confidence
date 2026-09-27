// 6.17 Checkbox: 22x22, radius 4, --t3 when off; on = green fill with a black 2px
// tick. A real checkbox underneath. With `label` it is a form checkbox (the 18+
// tick, §8.1). In task rows (R2-7, 27 Sep 2026) only the box ticks: `TickBox`, a button
// with role="checkbox" and a 44px tap area around the 22px box; the row opens the task.
import type { ComponentChildren } from "preact";
import { cls } from "../lib/cls";
import { Tick } from "./Icons";
import "./Checkbox.css";

export function Box({ on }: { on: boolean }) {
  return (
    <span class={cls("box", on && "on")} aria-hidden="true">
      {on && <Tick size={16} />}
    </span>
  );
}

type Props = { checked: boolean; onChange: (v: boolean) => void; label: ComponentChildren; disabled?: boolean; id?: string };

export function Checkbox({ checked, onChange, label, disabled, id }: Props) {
  return (
    <label class={cls("cb", disabled && "off")}>
      <input
        type="checkbox"
        class="vh"
        id={id}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange((e.currentTarget as HTMLInputElement).checked)}
      />
      <Box on={checked} />
      <span class="cbl">{label}</span>
    </label>
  );
}

/** R2-7: the tick box of a task row. Only it ticks; its click does not reach the row. */
export function TickBox({ on, label, onToggle, busy }: { on: boolean; label: string; onToggle: () => void; busy?: boolean }) {
  return (
    <button
      type="button"
      class="tickbox"
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      aria-busy={busy || undefined}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <Box on={on} />
    </button>
  );
}
