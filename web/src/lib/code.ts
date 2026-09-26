// Part A (26 Sep 2026): small pure helpers of the sign-in code screen
// (components/CodeStep.tsx), kept here so the unit tests can load them (test/code.test.ts).
import { ApiFailure } from "../api.ts";

/** "0:42" */
export function clock(s: number): string {
  const n = Math.max(0, Math.ceil(s));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
}

/** Keeps the digits of what was typed or pasted, at most 6 ("123 456" → "123456"). */
export function codeDigits(v: string): string {
  return v.replace(/\D/g, "").slice(0, 6);
}

/**
 * What a failed POST /api/auth/code means for the page. `recent`: a code already went to
 * this address a moment ago (the 60 s wait, or three codes in 15 minutes), so the code
 * screen is the right place to be; `wait` is the seconds until a new one may be sent.
 */
export function sendOutcome(e: unknown): { recent: boolean; wait: number; text: string } | null {
  if (!(e instanceof ApiFailure) || e.status !== 429) return null;
  const reason = e.body?.reason;
  const wait = Math.max(1, Math.ceil(Number(e.body?.retry_after_seconds ?? 60)));
  if (reason === "resend_wait") return { recent: true, wait, text: "A code was sent to this address a moment ago. Type that one." };
  if (reason === "email_limit") return { recent: true, wait, text: "Three codes went to this address in the last 15 minutes. Type the newest one, or wait for a new one." };
  return null;
}
