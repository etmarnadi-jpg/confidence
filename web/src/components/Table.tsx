// 6.12 Table: alternating row tones, no rules. Header cells in --faint mono;
// odd rows --t2 with 4px row-end corners. Columns may carry a cell class
// ("t" title, "n" number, "r" rank name) and `min` (hidden at 560px and under).
// Group rows ("Morning") start a new tbody. `done` rows mute the title; `you`
// rows get --accbg and the YOU tag is added by the caller.
import type { ComponentChildren, JSX } from "preact";
import { cls } from "../lib/cls";
import "./Table.css";

export type Col = { label: string; cls?: string; min?: boolean; hide?: boolean };
export type Cell = ComponentChildren | { v: ComponentChildren; cls?: string };
export type Row = { key?: string; cells: Cell[]; cls?: string; onClick?: () => void; label?: string };
export type Group = { label?: string; rows: Row[] };

type Props = {
  cols: Col[];
  rows?: Row[];
  groups?: Group[];
  fixed?: boolean;
  caption?: string;
  class?: string;
};

function isBox(c: Cell): c is { v: ComponentChildren; cls?: string } {
  return typeof c === "object" && c !== null && !Array.isArray(c) && "v" in (c as object);
}

export function Table({ cols, rows, groups, fixed, caption, class: c }: Props) {
  const body: Group[] = groups ?? [{ rows: rows ?? [] }];
  const row = (r: Row, i: number) => {
    const onKey = r.onClick
      ? (e: JSX.TargetedKeyboardEvent<HTMLTableRowElement>) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            r.onClick?.();
          }
        }
      : undefined;
    return (
      <tr
        key={r.key ?? i}
        class={cls(r.cls, r.onClick && "tap")}
        onClick={r.onClick}
        onKeyDown={onKey}
        tabIndex={r.onClick ? 0 : undefined}
        aria-label={r.label}
      >
        {r.cells.map((cell, j) => {
          const col = cols[j];
          const box = isBox(cell);
          return (
            <td key={j} class={cls(col?.cls, box && cell.cls, col?.min && "col-min") || undefined}>
              {box ? cell.v : cell}
            </td>
          );
        })}
      </tr>
    );
  };
  return (
    <table class={cls(fixed && "fixed", c)}>
      {caption && <caption class="vh">{caption}</caption>}
      <thead>
        <tr>
          {cols.map((col, j) => (
            <th key={j} scope="col" class={cls(col.min && "col-min", col.cls?.split(" ").includes("t") && "t") || undefined}>
              {col.hide ? <span class="vh">{col.label}</span> : col.label}
            </th>
          ))}
        </tr>
      </thead>
      {body.map((g, gi) => (
        <tbody key={gi}>
          {g.label && (
            <tr class="grp">
              <td colSpan={cols.length}>{g.label}</td>
            </tr>
          )}
          {g.rows.map(row)}
        </tbody>
      ))}
    </table>
  );
}
