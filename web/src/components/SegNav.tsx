// 6.3 Segmented nav (over 860px): a --t1 pill of links, padding 3px, gap 2px.
// Each link cond 600 14px uppercase .1em, --muted; hover --text; current --text
// on --t3 with aria-current. On one-page screens the current link follows the
// scroll (the Header's observer); in the app it follows the route.
import { cls } from "../lib/cls";
import "./SegNav.css";

export type NavItem = { href: string; label: string };

type Props = { items: NavItem[]; current?: string | null; label: string; spy?: boolean };

export function SegNav({ items, current, label, spy }: Props) {
  return (
    <nav class="top" aria-label={label}>
      {items.map((it) => {
        const on = current === it.href;
        return (
          <a key={it.href} href={it.href} class={cls(on && "on")} aria-current={on ? (spy ? "location" : "page") : undefined}>
            {it.label}
          </a>
        );
      })}
    </nav>
  );
}
