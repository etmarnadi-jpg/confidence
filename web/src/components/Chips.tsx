// 6.21 Chips (suggested prompts, filters): 36px, --t2, radius 4, body 500 14px.
// A selected filter is --t3 with --text. They wrap; they never scroll sideways.
import { cls } from "../lib/cls";
import "./Chips.css";

type Props = { items: string[]; selected?: string | null; onPick: (item: string) => void; label: string; filter?: boolean };

export function Chips({ items, selected, onPick, label, filter }: Props) {
  return (
    <div class="chips" role="group" aria-label={label}>
      {items.map((it) => (
        <button type="button" key={it} class={cls("chip", selected === it && "on")} aria-pressed={filter ? selected === it : undefined} onClick={() => onPick(it)}>
          {it}
        </button>
      ))}
    </div>
  );
}
