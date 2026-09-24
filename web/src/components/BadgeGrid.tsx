// 6.30 Badge grid: tiles 4 across (2 on phones), 110px tall, 16px padding.
// Earned: the name in cond 700 22px, the date in mono 12px muted, and a green
// 8x8 square top right. Not earned: the name in --faint and how to earn it in
// mono 12px faint. No icons, no emoji. At 400px and under a name with a word of 10
// letters or more spans both columns, so no word is cut in two.
import { cls } from "../lib/cls";
import "./BadgeGrid.css";

export type Badge = { key: string; name: string; earned: string | null; how: string };

/** A word of 10 letters or more does not fit half a 400 px phone at 22px. */
const wide = (name: string) => Math.max(...name.split(/\s+/).map((w) => w.length)) >= 10;

export function BadgeGrid({ badges }: { badges: Badge[] }) {
  return (
    <div class="bg">
      {badges.map((b) => (
        <div class={cls("tile", "bdg", b.earned ? "got" : "not", wide(b.name) && "wide")} key={b.key}>
          <p class="bdg-n">{b.name}</p>
          <p class="bdg-s">{b.earned ?? b.how}</p>
          {b.earned && <i aria-label="Earned" role="img" />}
        </div>
      ))}
    </div>
  );
}
