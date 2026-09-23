// 6.8 Big number block: label on top, the number in Score or Stat size, and an
// optional change note beside it (green for a rise, muted with a minus sign for
// a drop, never red). A null number prints "—"; a null change prints nothing.
import { Mono } from "./Mono";
import "./BigNumber.css";

type Props = {
  label: string;
  value: number | string | null;
  size?: "score" | "stat";
  delta?: number | null;
  /** Words after the change, e.g. "vs last week" (a line break goes after "vs"). */
  deltaText?: string;
  unit?: string;
};

export function formatDelta(d: number): string {
  if (d > 0) return `+${d}`;
  if (d < 0) return `−${Math.abs(d)}`;
  return "0";
}

export function BigNumber({ label, value, size = "score", delta, deltaText = "vs last week", unit }: Props) {
  const [first, ...rest] = deltaText.split(" ");
  return (
    <div>
      <Mono>{label}</Mono>
      <div class={size === "score" ? "score" : "score sz"}>
        <b>{value === null ? "—" : value}</b>
        {unit && <small class="u">{unit}</small>}
        {delta !== undefined && delta !== null && (
          <small class={delta < 0 ? "down" : undefined}>
            {formatDelta(delta)} {first}
            {rest.length > 0 && <br />}
            {rest.join(" ")}
          </small>
        )}
      </div>
    </div>
  );
}
