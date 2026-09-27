// Calendar K: the day row (CALENDAR-SPEC-2026-09-26 section 1), on Today and on the landing
// sample. Seven days, Monday to Sunday, across the top of the task list: a tab list, one tab
// per day ("Tuesday 22 September, 3 of 6 done"), the picked one selected; arrow keys, Home
// and End move between days and pick them. Above it the week ("21-27 Sep") and, when the
// caller gives them, Prev (a whole week back), Today and Next (a whole week ahead).
// Each cell: the short day name, the date number (today's in the accent) and the day's
// "done/tasks" in mono (past days and today; nothing for future days).
import type { JSX } from "preact";
import { useRef } from "preact/hooks";
import { cls } from "../lib/cls";
import { dayNum, shortDay } from "../lib/days";
import "./DayRow.css";

export type DayCell = {
  date: string;
  /** Spoken label, e.g. "Tuesday 22 September, 3 of 6 done". */
  label: string;
  /** "3/6" under the number; "" for nothing. */
  count: string;
  today: boolean;
};

type Props = {
  days: DayCell[];
  picked: string;
  onPick: (date: string) => void;
  weekLabel: string;
  /** The id of the element that shows the picked day (role="tabpanel"). */
  panelId: string;
  onPrev?: () => void;
  onNext?: () => void;
  onToday?: () => void;
  prevOff?: boolean;
  nextOff?: boolean;
  /** The spoken name of the week ("This week", "Next week", or its dates). */
  weekName?: string;
};

export const dayTabId = (date: string) => `day-${date}`;

export function DayRow({ days, picked, onPick, weekLabel, panelId, onPrev, onNext, onToday, prevOff, nextOff, weekName }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const move = (to: number) => {
    const d = days[Math.max(0, Math.min(days.length - 1, to))];
    if (!d) return;
    onPick(d.date);
    list.current?.querySelector<HTMLButtonElement>(`#${dayTabId(d.date)}`)?.focus();
  };
  const onKey = (e: JSX.TargetedKeyboardEvent<HTMLButtonElement>, i: number) => {
    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? days.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    move(to);
  };
  const controls = onPrev || onNext || onToday;
  return (
    <div class="dr">
      <div class="dr-top">
        <p class="mono dr-wk" aria-live="polite">
          <span class="vh">{weekName ? `${weekName}, ` : ""}</span>
          {weekLabel}
        </p>
        {controls && (
          <div class="dr-nav">
            {onPrev && (
              <button type="button" class="btn q dr-b" onClick={onPrev} disabled={prevOff} aria-label="Previous week">
                Prev
              </button>
            )}
            {onToday && (
              <button type="button" class="btn q dr-b" onClick={onToday}>
                Today
              </button>
            )}
            {onNext && (
              <button type="button" class="btn q dr-b" onClick={onNext} disabled={nextOff} aria-label="Next week">
                Next
              </button>
            )}
          </div>
        )}
      </div>
      <div class="dr-days" role="tablist" aria-label="Days of the week" ref={list}>
        {days.map((d, i) => {
          const on = d.date === picked;
          return (
            <button
              key={d.date}
              type="button"
              role="tab"
              id={dayTabId(d.date)}
              class={cls("dr-d", on && "on", d.today && "now")}
              aria-selected={on}
              aria-controls={panelId}
              aria-label={d.label}
              tabIndex={on ? 0 : -1}
              onClick={() => onPick(d.date)}
              onKeyDown={(e) => onKey(e, i)}
            >
              <span class="dr-n" aria-hidden="true">
                {shortDay(d.date)}
              </span>
              <span class="dr-dt" aria-hidden="true">
                {dayNum(d.date)}
              </span>
              <span class="dr-c" aria-hidden="true">
                {d.count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
