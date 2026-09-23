// clean() for displayed model text (FULL-BUILD-SPEC §1.13, design spec §8):
// - a dash between two digits becomes "-" ("19–25%" → "19-25%");
// - other em and en dashes become ", ", or ". " when a new sentence follows
//   (the next word starts with a capital letter);
// - "!" becomes "." ("?!" and "!?" become "?");
// - runs of spaces collapse to one; line breaks are kept.
// Server messages and model output go through it before they are shown.

const DASH = "[\\u2013\\u2014]";

export function clean(input: string | null | undefined): string {
  if (!input) return "";
  let s = String(input);
  // Number ranges: "19–25%", "3 — 4".
  s = s.replace(new RegExp(`(\\d)[ \\t]*${DASH}[ \\t]*(?=\\d)`, "g"), "$1-");
  // A dash at the very start or end of a line is dropped.
  s = s.replace(new RegExp(`^[ \\t]*${DASH}+[ \\t]*`, "gm"), "");
  s = s.replace(new RegExp(`[ \\t]*${DASH}+[ \\t]*$`, "gm"), "");
  // A dash before punctuation is dropped: "word —." → "word.".
  s = s.replace(new RegExp(`[ \\t]*${DASH}+[ \\t]*(?=[.,;:?!])`, "g"), "");
  // Between sentences: the next word starts with a capital letter.
  s = s.replace(new RegExp(`([^\\s])[ \\t]*${DASH}+[ \\t]*(?=[A-Z])`, "g"), (_m, before: string) => (/[.?]/.test(before) ? `${before} ` : `${before}. `));
  // Any other dash: a comma.
  s = s.replace(new RegExp(`[ \\t]*${DASH}+[ \\t]*`, "g"), ", ");
  // Exclamation marks.
  s = s.replace(/!+\?+|\?+!+/g, "?");
  s = s.replace(/[.!]*!+[.!]*/g, ".");
  // Tidy what the replacements can leave behind.
  s = s.replace(/,\s*,/g, ",");
  s = s.replace(/,([.?;:])/g, "$1");
  s = s.replace(/[ \t]{2,}/g, " ");
  s = s.replace(/[ \t]+([.,;:?])/g, "$1");
  return s.trim();
}

/** 1140 → "1,140" (design spec §8: numbers with commas). */
export function num(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}
