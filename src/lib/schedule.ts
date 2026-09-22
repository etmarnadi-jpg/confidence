// Pure rules for the hourly cron (§4.14, §4.12, §6.2). Imports only dates.ts,
// so the unit tests can load it in plain Node.
import { addDays, localDate } from "./dates.ts";

const hourFmt = new Map<string, Intl.DateTimeFormat>();

/** The local hour (0–23) in `tz` at `now`. */
export function localHour(tz: string, now: Date): number {
  let f = hourFmt.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" });
    hourFmt.set(tz, f);
  }
  return Number(f.format(now)) % 24;
}

/** "07:30" → 7. Anything else → null. */
export function hourOf(hhmm: string | null | undefined): number | null {
  const m = /^([01]\d|2[0-3]):[0-5]\d$/.exec(hhmm ?? "");
  return m ? Number(m[1]) : null;
}

export const STREAK_RISK_HOUR = 20;

export interface NotifyUser {
  id: string;
  timezone: string | null;
  notify_morning: string | null;
  notify_evening: string | null;
  muted: number | null;
}

export interface Due {
  user_id: string;
  date: string;
  hour: number;
  /** Candidate kinds; streak_risk still needs "no task done today and a live streak". */
  kinds: ("morning" | "evening" | "streak_risk")[];
}

/**
 * Which users are due this hour: their local time is in the hour of
 * notify_morning / notify_evening, or it is 20:00 local (streak risk).
 * Muted users get nothing.
 */
export function dueThisHour(users: NotifyUser[], now: Date, defaultTz = "America/Los_Angeles"): Due[] {
  const out: Due[] = [];
  for (const u of users) {
    if (u.muted === 1) continue;
    const tz = u.timezone || defaultTz;
    let hour: number;
    try {
      hour = localHour(tz, now);
    } catch {
      continue;
    }
    const kinds: Due["kinds"] = [];
    if (hourOf(u.notify_morning ?? "07:30") === hour) kinds.push("morning");
    if (hourOf(u.notify_evening ?? "20:00") === hour) kinds.push("evening");
    if (hour === STREAK_RISK_HOUR) kinds.push("streak_risk");
    if (kinds.length) out.push({ user_id: u.id, date: localDate(tz, now), hour, kinds });
  }
  return out;
}

/** Users for whom it is local midnight (the hour 00): yesterday's streak day is settled then (§6.2). */
export function atLocalMidnight(users: NotifyUser[], now: Date, defaultTz = "America/Los_Angeles"): { user_id: string; yesterday: string }[] {
  const out: { user_id: string; yesterday: string }[] = [];
  for (const u of users) {
    const tz = u.timezone || defaultTz;
    try {
      if (localHour(tz, now) === 0) out.push({ user_id: u.id, yesterday: addDays(localDate(tz, now), -1) });
    } catch {
      /* bad timezone: skip */
    }
  }
  return out;
}

/** The text of each scheduled notification (§4.14). */
export function morningText(total: number): string {
  return total > 0 ? `Your plan is ready: ${total} task${total === 1 ? "" : "s"}` : "Good morning. Open Confidence to get today's plan.";
}
export function eveningText(left: number, total: number): string {
  if (total === 0) return "Evening review: no tasks today. Plan tomorrow in two minutes.";
  return left > 0 ? `Evening review: ${left} left` : "Evening review: all done today. Nice work.";
}
export function streakRiskText(current: number): string {
  return `Your ${current}-day streak ends tonight. One task keeps it alive.`;
}

/**
 * A challenge's week is over everywhere once it is Monday 14:00 UTC after it
 * (Sunday midnight in UTC−12 is Monday 12:00 UTC; two hours to spare).
 * Returns the latest week_start that is finished at `now`.
 */
export function lastFinishedWeekStart(now: Date): string {
  const shifted = new Date(now.getTime() - 14 * 3600_000).toISOString().slice(0, 10);
  return addDays(shifted, -7);
}

/** §4.12: the higher count wins; a tie (including 0–0) has no winner. */
export function challengeWinner(creatorId: string, opponentId: string, creatorProgress: number, opponentProgress: number): string | null {
  if (creatorProgress === opponentProgress) return null;
  return creatorProgress > opponentProgress ? creatorId : opponentId;
}
