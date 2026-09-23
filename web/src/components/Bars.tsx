// Horizontal bars in the pillar look (6.10, 6.16 "bars by category"): a grid of
// rows `78px 1fr 30px`, label, track, value. The highest row's fill is green
// (ties: the first). A null value draws an empty track and "—".
import { cls } from "../lib/cls";
import { Bar } from "./Bar";
import "./Bars.css";

export type BarRow = { label: string; value: number | null; shown?: string };

type Props = { rows: BarRow[]; max?: number; still?: boolean; label?: string; class?: string };

export function topIndex(rows: BarRow[]): number {
  let best = -1;
  let at = -1;
  rows.forEach((r, i) => {
    if (r.value !== null && Number.isFinite(r.value) && r.value > best) {
      best = r.value;
      at = i;
    }
  });
  return at;
}

export function Bars({ rows, max = 100, still, label, class: c }: Props) {
  const top = topIndex(rows);
  const spoken = rows.map((r) => `${r.label} ${r.value === null ? "no value" : r.shown ?? r.value}`).join(", ");
  return (
    <div class={cls("pillars", c)} role="img" aria-label={label ? `${label}: ${spoken}` : spoken}>
      {rows.map((r, i) => (
        <div class={cls("pl", i === top && "top")} key={r.label}>
          <span class="lab">{r.label}</span>
          <Bar pct={r.value === null ? null : (r.value / max) * 100} tone={i === top ? "acc" : "text"} still={still} />
          <em>{r.value === null ? "—" : r.shown ?? String(r.value)}</em>
        </div>
      ))}
    </div>
  );
}
