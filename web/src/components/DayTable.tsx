// Calendar K: a day's tasks, look only (no tick boxes), for a day picked in the day row.
// What it shows is day-table-model.ts (past: the record with XP earned; future: the plan
// with "You can tick these off on the day."; the landing's today: done or open). Grouped
// Morning, Afternoon, Evening like the live list, with the summary strip under it.
import { statusClass } from "./Status";
import { SummaryStrip } from "./SummaryStrip";
import { Table } from "./Table";
import type { When } from "../data/types";
import { dayTableModel, type LookGroup } from "./day-table-model";
import "./DayRow.css";

export type { LookGroup, LookTask } from "./day-table-model";

export function DayTable({ when, groups, caption }: { when: When; groups: LookGroup[]; caption: string }) {
  const v = dayTableModel(when, groups);
  return (
    <>
      {v.note && <p class="dt-note">{v.note}</p>}
      <Table
        caption={caption}
        cols={v.cols}
        groups={v.groups.map((g) => ({
          label: g.label,
          rows: g.rows.map((r) => ({
            key: r.key,
            cls: r.done ? "done" : undefined,
            cells: r.cells.map((c) => (typeof c === "string" ? c : { v: c.word, cls: statusClass(c.word) })),
          })),
        }))}
      />
      <SummaryStrip left={v.strip.left} right={v.strip.right} />
    </>
  );
}
