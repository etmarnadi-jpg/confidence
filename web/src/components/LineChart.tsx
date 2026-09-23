// 6.16 Line over time (score, bodyweight, XP): a 2px --text line, no fill, no
// dots except the last point (a 6px green square). Faint mono 11px labels at
// the two ends only. No grid lines: 4 alternating --t2 bands mark quarters.
import "./LineChart.css";

type Props = {
  values: Array<number | null>;
  /** Labels for the first and last point, e.g. "1 JUL" and "23 SEP". */
  ends: [string, string];
  min?: number;
  max?: number;
  ariaLabel: string;
};

const W = 350;
const H = 140;

export function LineChart({ values, ends, min, max, ariaLabel }: Props) {
  const real = values.filter((v): v is number => v !== null && Number.isFinite(v));
  const lo = min ?? (real.length ? Math.min(...real) : 0);
  const hi = max ?? (real.length ? Math.max(...real) : 1);
  const span = hi - lo || 1;
  const step = values.length > 1 ? (W - 6) / (values.length - 1) : 0;
  const pts = values.map((v, i) => (v === null || !Number.isFinite(v) ? null : { x: 3 + step * i, y: 3 + (H - 6) * (1 - (v - lo) / span) }));
  // Break the line at gaps.
  const paths: string[] = [];
  let cur = "";
  for (const p of pts) {
    if (!p) {
      if (cur) paths.push(cur);
      cur = "";
      continue;
    }
    cur += `${cur ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  }
  if (cur) paths.push(cur);
  const last = [...pts].reverse().find((p) => p !== null) ?? null;
  return (
    <div class="lc-wrap">
    <svg class="lc" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel}>
      <g class="bd">
        <rect x="0" y="0" width={W} height={H / 4} />
        <rect x="0" y={H / 2} width={W} height={H / 4} />
      </g>
      {paths.map((d, i) => (
        <path key={i} d={d} class="ln" />
      ))}
      {last && <rect class="pt" x={last.x - 3} y={last.y - 3} width="6" height="6" />}
    </svg>
    <p class="lc-ax" aria-hidden="true">
      <span>{ends[0]}</span>
      <span>{ends[1]}</span>
    </p>
    </div>
  );
}
