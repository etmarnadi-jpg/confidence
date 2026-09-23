// The marketing page's sections, used by its header, menu sheet and footer.
// On other pages the same links point back to `/` (e.g. "/#today").
import type { NavItem } from "../components/SegNav";

const SECTIONS: Array<[string, string]> = [
  ["score", "Score"],
  ["today", "Today"],
  ["ranks", "Ranks"],
  ["start", "Start"],
];

export function siteNav(onHome: boolean): NavItem[] {
  return SECTIONS.map(([id, label]) => ({ href: `${onHome ? "" : "/"}#${id}`, label }));
}
