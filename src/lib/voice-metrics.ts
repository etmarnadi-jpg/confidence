// §5.5 voice: pace and fillers are counted in code, not by the model.
// Pure module so the unit tests can load it.

/** Filler words and phrases (multi-word first so "you know" is not also counted as nothing). */
export const FILLERS = ["you know", "i mean", "kind of", "sort of", "um", "umm", "uh", "uhh", "er", "erm", "ah", "like", "so", "basically", "actually", "literally"] as const;

export function wordCount(transcript: string): number {
  const w = transcript.toLowerCase().match(/[a-z0-9']+/g);
  return w ? w.length : 0;
}

/** Words per minute, rounded. */
export function paceWpm(transcript: string, durationS: number): number {
  if (durationS <= 0) return 0;
  return Math.round(wordCount(transcript) / (durationS / 60));
}

/** Counts every filler (whole words only). Returns the total and the fillers found, most used first. */
export function countFillers(transcript: string): { filler_count: number; fillers: string[]; by_word: Record<string, number> } {
  let t = ` ${transcript.toLowerCase().replace(/[^a-z0-9'\s]+/g, " ").replace(/\s+/g, " ")} `;
  const by: Record<string, number> = {};
  for (const f of FILLERS) {
    const re = new RegExp(` ${f.replace(/ /g, " ")}(?= )`, "g");
    const n = (t.match(re) ?? []).length;
    if (n) {
      by[f] = n;
      // Remove matched phrases so their words are not counted again.
      t = t.replace(re, " ");
    }
  }
  const fillers = Object.entries(by)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([w]) => w);
  return { filler_count: Object.values(by).reduce((s, n) => s + n, 0), fillers, by_word: by };
}
