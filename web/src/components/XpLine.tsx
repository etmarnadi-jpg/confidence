// 6.11 Progress line (XP line): "Silver · 2,340 XP" | green bar | "660 to Gold".
// On phones the bar drops to its own row under the two texts.
import { cls } from "../lib/cls";
import { Bar } from "./Bar";
import "./XpLine.css";

type Props = { rank: string; xp: string; pct: number; next: string; still?: boolean; class?: string; flat?: boolean };

export function XpLine({ rank, xp, pct, next, still, class: c, flat }: Props) {
  return (
    <div class={cls(!flat && "tile", "xpline", flat && "flat", c)}>
      <span>
        <b>{rank}</b> · {xp}
      </span>
      <Bar pct={pct} tone="acc" h={10} still={still} />
      <span>{next}</span>
    </div>
  );
}
