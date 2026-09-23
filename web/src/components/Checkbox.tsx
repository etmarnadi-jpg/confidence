// 6.17 Checkbox: 22x22, radius 4, --t3 when off; on = green fill with a black 2px
// tick. A real checkbox underneath. With `label` it is a form checkbox (the 18+
// tick, §8.1); in task rows the row itself is the tap target and the box is
// drawn with `Box` (aria-hidden), the row carrying role="checkbox".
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
