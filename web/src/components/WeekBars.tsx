// 6.16 Week bars: hand-drawn SVG, 34 wide, 16 apart, 150 tall, viewBox 0 0 350 170
// for 7 bars (longer runs, 12 weeks or 30 days, fit one 560-wide box). Each bar has a
// full-height --t3 track; past bars fill --text, the current one green, future
// ones are track only. Labels under the bars in Plex Mono 11px muted, the
// current one green. role="img" with a spoken label.
import { cls } from "../lib/cls";
import "./WeekBars.css";

type Props = {
  /** One value per bar; null = nothing yet (track only). */
  values: Array<number | null>;
  labels: string[];
  /** Index of the current bar (today, this week). Bars after it are future. -1 = none. */
  current: number;
  max?: number;
  ariaLabel: string;
  still?: boolean;
};

export function WeekBars({ values, labels, current, max = 100, ariaLabel, still }: Props) {
  const n = values.length;
  // Up to 7 bars: 34 wide, 16 apart (the look file). More (12 weeks, 30 days): a
  // 560-wide box, bars at 68% of their share, so a long run stays a low strip.
  const fit = n > 7;
  const pitch = fit ? 560 / n : 50;
  const bw = fit ? Math.round(pitch * 0.68 * 10) / 10 : 34;
  const w = fit ? 560 : n * 50;
  const top = max > 0 ? max : 1;
  const bars = values.map((v, i) => {
    const h = v === null || i > current && current >= 0 ? 0 : Math.round((150 * Math.max(0, Math.min(v, top))) / top);
    return { x: fit ? Math.round((pitch * i + (pitch - bw) / 2) * 10) / 10 : 6 + 50 * i, h };
  });
  return (
    <svg class={cls("wb", !still && "grow")} viewBox={`0 0 ${w} 170`} role="img" aria-label={ariaLabel}>
      <g class="tr">
        {bars.map((b, i) => (
          <rect key={i} x={b.x} y="0" width={bw} height="150" rx="2" />
        ))}
      </g>
      <g class="pa">
        {bars.map((b, i) => (i < current || current < 0) && b.h > 0 ? <rect key={i} x={b.x} y={150 - b.h} width={bw} height={b.h} rx="2" /> : null)}
      </g>
      {current >= 0 && bars[current] && bars[current]!.h > 0 && (
        <rect class="td" x={bars[current]!.x} y={150 - bars[current]!.h} width={bw} height={bars[current]!.h} rx="2" />
      )}
      <g class="lb">
        {labels.map((l, i) => (
          <text key={i} x={fit ? Math.round((pitch * i + pitch / 2) * 10) / 10 : 23 + 50 * i} y="167" class={i === current ? "td" : undefined}>
            {l}
          </text>
        ))}
      </g>
    </svg>
  );
}
