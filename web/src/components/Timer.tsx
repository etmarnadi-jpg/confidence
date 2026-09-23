// 6.27 Timer display (focus, rest, breathing): the number in Score size, mm:ss,
// centred in its tile (the only centred component). Mono label above, a 10px
// progress bar below (green fill for elapsed). Paused: the number goes --muted
// and the label says PAUSED.
import { cls } from "../lib/cls";
import { Bar } from "./Bar";
import "./Timer.css";

export function mmss(total: number): string {
  const s = Math.max(0, Math.floor(total));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

type Props = { label: string; seconds: number; progress: number; paused?: boolean; class?: string };

export function Timer({ label, seconds, progress, paused, class: c }: Props) {
  return (
    <div class={cls("tm", paused && "paused", c)}>
      <p class="mono">{paused ? "Paused" : label}</p>
      <p class="tm-n" role="timer" aria-live="off">
        {mmss(seconds)}
      </p>
      <Bar pct={progress} tone="acc" h={10} still />
    </div>
  );
}
