// 6.2 Header (sticky): 60px (plus the top safe area), --bg, side padding --g.
// Left: the wordmark CONFIDENCE with an 8x8 green square, linking to the home of
// the current area. Middle: the segmented nav (6.3). Right, pushed with
// margin-left:auto, gap 8px: the Menu button (phones, marketing only) and at most
// one primary button (38px, 14px text). On the marketing page the current nav
// link follows the scroll (IntersectionObserver, rootMargin -30% 0px -60% 0px).
// Part D: `brand` puts the Aivorlabs mark last on the right (the marketing page only):
// symbol and word from 561 px up, the symbol alone from 390 to 560 px, and under 390 px
// (no room even for the symbol) the mark moves to the end of the Menu sheet.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { cls } from "../lib/cls";
import { AivorMark } from "./AivorMark";
import { MenuButton, MenuSheet } from "./MenuSheet";
import { SegNav, type NavItem } from "./SegNav";
import "./Header.css";

type Props = {
  home: string;
  nav?: NavItem[];
  navLabel?: string;
  /** Route-based current link (app screens). */
  current?: string | null;
  /** Follow the scroll: hrefs are "#id" (or "/#id") of sections on this page. */
  spy?: boolean;
  /** Menu button and sheet on phones (marketing and legal pages). */
  menu?: boolean;
  /** Right side: one primary button, or a Quiet / Secondary control. */
  action?: ComponentChildren;
  /** /dev/components only: not sticky, the sheet drawn in place. */
  demo?: boolean;
  menuOpen?: boolean;
  /** Part D: the Aivorlabs mark at the far right (the marketing page only). */
  brand?: boolean;
  /** Fix round 1 (R1-13): one more link in the Menu sheet, after the sections. */
  menuExtra?: NavItem;
};

let seq = 0;

export function Header({ home, nav, navLabel = "Main", current, spy, menu, action, demo, menuOpen, brand, menuExtra }: Props) {
  const [open, setOpen] = useState(!!menuOpen);
  const [seen, setSeen] = useState<string | null>(null);
  const [sheetId] = useState(() => `sheet${++seq > 1 ? seq : ""}`);
  useEffect(() => {
    if (!spy || !nav || typeof IntersectionObserver === "undefined") return;
    const ids = nav.map((n) => n.href.split("#")[1]).filter((x): x is string => !!x);
    const els = ids.map((id) => document.getElementById(id)).filter((x): x is HTMLElement => !!x);
    if (!els.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            const hit = nav.find((n) => n.href.endsWith(`#${e.target.id}`));
            if (hit) setSeen(hit.href);
          }
        }
      },
      { rootMargin: "-30% 0px -60% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [spy, nav]);
  return (
    <>
      <header class={cls("hd", demo && "demo", brand && "brand")}>
        <a class="mark" href={home}>
          CONFIDENCE<i />
        </a>
        {nav && <SegNav items={nav} current={spy ? seen : current} label={navLabel} spy={spy} />}
        <div class="hr">
          {menu && nav && <MenuButton open={open} onToggle={() => setOpen(!open)} controls={sheetId} demo={demo} />}
          {action}
          {brand && <AivorMark kind="bar" />}
        </div>
      </header>
      {menu && nav && <MenuSheet id={sheetId} open={open} items={nav} onClose={() => setOpen(false)} label={navLabel} demo={demo && open} brand={brand} extra={menuExtra} />}
    </>
  );
}
