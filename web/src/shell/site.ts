// The marketing page's sections, used by its header, menu sheet and footer.
// On other pages the same links point back to `/` (e.g. "/#day").
// Part E: "How it works / A sample day / Ranks / FAQ" (was "Score / Today / Ranks / Start").
import type { NavItem } from "../components/SegNav";

const SECTIONS: Array<[string, string]> = [
  ["how", "How it works"],
  ["day", "A sample day"],
  ["ranks", "Ranks"],
  ["faq", "FAQ"],
];

export function siteNav(onHome: boolean): NavItem[] {
  return SECTIONS.map(([id, label]) => ({ href: `${onHome ? "" : "/"}#${id}`, label }));
}
