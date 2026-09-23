// 6.30 Badge grid: tiles 4 across (2 on phones), 110px tall, 16px padding.
// Earned: the name in cond 700 22px, the date in mono 12px muted, and a green
// 8x8 square top right. Not earned: the name in --faint and how to earn it in
// mono 12px faint. No icons, no emoji.
import { cls } from "../lib/cls";
import "./BadgeGrid.css";

export type Badge = { key: string; name: string; earned: string | null; how: string };

export function BadgeGrid({ badges }: { badges: Badge[] }) {
  return (
    <div class="bg">
      {badges.map((b) => (
        <div class={cls("tile", "bdg", b.earned ? "got" : "not")} key={b.key}>
          <p class="bdg-n">{b.name}</p>
          <p class="bdg-s">{b.earned ?? b.how}</p>
          {b.earned && <i aria-label="Earned" role="img" />}
        </div>
      ))}
    </div>
  );
}
