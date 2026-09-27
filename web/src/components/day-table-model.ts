// Calendar K: what the look-only day table (DayTable.tsx) shows, as data, so the web tests
// can check it without a browser: the columns, each row's cells and the summary strip.
// - past: Task | Min | Earned | Status (Done, Skipped, Missed); the strip from what was earned;
// - future: the line "You can tick these off on the day." and Task | Min | XP, no status;
// - today (the landing sample; the app's today is the live list): Task | Min | XP | Status.
// No column holds a tick box: every day but the app's today is look only.
import type { DayStatus, When } from "../data/types.ts";
import { num } from "../text.ts";

export type LookTask = { key: string; title: string; minutes: number; xp: number; xp_earned: number; status: DayStatus };
export type LookGroup = { label: string; tasks: LookTask[] };
export type LookWord = "Done" | "Skipped" | "Missed" | "Open";
export type LookCell = string | { word: LookWord };
export type LookModel = {
  note: string | null;
  cols: Array<{ label: string; cls?: string; min?: boolean }>;
  groups: Array<{ label: string; rows: Array<{ key: string; done: boolean; cells: LookCell[] }> }>;
  strip: { left: string; right: string };
};

const WORD: Record<DayStatus, LookWord | null> = { done: "Done", skipped: "Skipped", missed: "Missed", todo: "Open", planned: null };

/** The summary strip's two halves for the day being looked at. */
export function dayStrip(when: When, tasks: LookTask[]): { left: string; right: string } {
  const planned = tasks.reduce((s, t) => s + t.xp, 0);
  if (when === "future") return { left: `${tasks.length} ${tasks.length === 1 ? "task" : "tasks"} planned`, right: `${num(planned)} XP to earn` };
  const done = tasks.filter((t) => t.status === "done");
  const pct = tasks.length ? Math.round((done.length / tasks.length) * 100) : 0;
  // Today counts the done tasks' XP as the live list does; a past day what they actually paid.
  const got = when === "past" ? done.reduce((s, t) => s + t.xp_earned, 0) : done.reduce((s, t) => s + t.xp, 0);
  // Fix round 1 (R1-20): the % is the share of tasks done, so it sits with the task count;
  // the XP half is only XP ("110 / 155 XP · 67%" read as 67% of the XP, which is 71%).
  return { left: `${done.length} of ${tasks.length} done · ${pct}%`, right: `${num(got)} / ${num(planned)} XP` };
}

export function dayTableModel(when: When, groups: LookGroup[]): LookModel {
  const future = when === "future";
  const past = when === "past";
  return {
    note: future ? "You can tick these off on the day." : null,
    cols: future
      ? [{ label: "Task", cls: "t" }, { label: "Min", cls: "n", min: true }, { label: "XP", cls: "n" }]
      : [{ label: "Task", cls: "t" }, { label: "Min", cls: "n", min: true }, { label: past ? "Earned" : "XP", cls: "n" }, { label: "Status" }],
    groups: groups
      .filter((g) => g.tasks.length)
      .map((g) => ({
        label: g.label,
        rows: g.tasks.map((t) => {
          const word = WORD[t.status];
          const xp = String(past ? t.xp_earned : t.xp);
          return { key: t.key, done: t.status === "done", cells: future || !word ? [t.title, String(t.minutes), xp] : [t.title, String(t.minutes), xp, { word }] };
        }),
      })),
    strip: dayStrip(when, groups.flatMap((g) => g.tasks)),
  };
}
