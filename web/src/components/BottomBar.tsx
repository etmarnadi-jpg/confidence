// 6.5 Bottom bar (app screens, 860px and under): fixed to the bottom, --bg,
// one --t1 segmented strip of five equal 48px links, text only: TODAY, TRAIN,
// FOCUS, COACH, YOU. Current --text on --t3. `main.app` gets 72px plus the safe
// area of bottom padding so nothing hides under it. Over 860px the same five
// sit in the header nav instead.
import { cls } from "../lib/cls";
import type { NavItem } from "./SegNav";
import "./BottomBar.css";

export const APP_NAV: NavItem[] = [
  { href: "/app", label: "Today" },
  { href: "/app/train", label: "Train" },
  { href: "/app/focus", label: "Focus" },
  { href: "/app/coach", label: "Coach" },
  { href: "/app/you", label: "You" },
];

export function BottomBar({ current, demo }: { current: string | null; demo?: boolean }) {
  return (
    <div class={cls("bbar", demo && "demo")}>
      <nav aria-label="Main">
        {APP_NAV.map((it) => (
          <a key={it.href} href={it.href} class={cls(current === it.href && "on")} aria-current={current === it.href ? "page" : undefined}>
            {it.label}
          </a>
        ))}
      </nav>
    </div>
  );
}
