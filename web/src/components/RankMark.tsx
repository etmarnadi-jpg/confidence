// 6.29 Rank mark: a --t3 square (56px; 88px on the rank screen hero; 28px in
// tables), radius 4, the level number in cond 700 ("03"). Current rank: green
// square, black number. Locked: --t2 square, --faint number. Beside it (when
// given): the rank name in the Rank style and the motto in muted body.
import { cls } from "../lib/cls";
import "./RankMark.css";

type Props = { level: number; size?: 28 | 56 | 88; state?: "current" | "locked" | "done"; name?: string; motto?: string };

export function RankMark({ level, size = 56, state = "done", name, motto }: Props) {
  const mark = (
    <span class={cls("rm", `rm${size}`, state === "current" && "cur", state === "locked" && "lock")} aria-hidden={name ? true : undefined}>
      {String(level).padStart(2, "0")}
    </span>
  );
  if (!name) return mark;
  return (
    <div class="rmx">
      {mark}
      <div>
        <p class="rank">{name}</p>
        {motto && <p class="muted">{motto}</p>}
      </div>
    </div>
  );
}
