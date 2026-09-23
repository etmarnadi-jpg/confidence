// 6.31 Calendar (workout history, streak) with FULL-BUILD-SPEC §8.23: 7 columns
// of square tiles, 6px gap, day number in mono 12px top left. Active day --text
// fill with a black number; frozen day --muted fill with a black number; today
// green; no activity --t2; future --t1. Month name in H2 above with Quiet "Prev"
// and "Next". Under it, the key: an 8x8 --text square "ACTIVE" and an 8x8
// --muted square "FROZEN" (streak calendar only). Each day's aria-label reads
// "Wed 23 Sep, active" / "frozen" / "no activity". Weeks start on Monday.
import { cls } from "../lib/cls";
import { Button } from "./Button";
import "./Calendar.css";

export type CalDay = { date: string; active: boolean; frozen?: boolean };

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function parts(date: string) {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return { y, m, d, dow };
}

export function dayLabel(date: string): string {
  const { m, d, dow } = parts(date);
  return `${DOW[dow]} ${d} ${MON[m - 1]}`;
}

type Props = { month: string; days: CalDay[]; today: string; onPrev?: () => void; onNext?: () => void; frozenKey?: boolean; nextDisabled?: boolean };

export function Calendar({ month, days, today, onPrev, onNext, frozenKey, nextDisabled }: Props) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const first = days[0] ? parts(days[0].date).dow : new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const lead = (first + 6) % 7;
  return (
    <div class="cal">
      <div class="cal-head">
        <h2 class="h2">{`${MONTH[m - 1]} ${y}`}</h2>
        <div>
          <Button kind="q" onClick={onPrev}>
            Prev
          </Button>
          <Button kind="q" onClick={onNext} disabled={nextDisabled}>
            Next
          </Button>
        </div>
      </div>
      <div class="cal-grid" role="list">
        {Array.from({ length: lead }, (_, i) => (
          <span key={`b${i}`} class="cal-b" aria-hidden="true" />
        ))}
        {days.map((day) => {
          const isToday = day.date === today;
          const future = day.date > today;
          const state = day.active ? "active" : day.frozen ? "frozen" : "no activity";
          return (
            <span
              role="listitem"
              key={day.date}
              class={cls("cal-d", isToday ? "td" : future ? "fu" : day.active ? "a" : day.frozen ? "fz" : "no")}
              aria-label={`${dayLabel(day.date)}, ${state}`}
            >
              {parts(day.date).d}
            </span>
          );
        })}
      </div>
      {frozenKey && (
        <p class="cal-key mono">
          <span>
            <i class="k a" />
            Active
          </span>
          <span>
            <i class="k fz" />
            Frozen
          </span>
        </p>
      )}
    </div>
  );
}
