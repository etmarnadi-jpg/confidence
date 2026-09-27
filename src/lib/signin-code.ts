// Part A (26 Sep 2026, SIGNIN-CLEANUP-MARK-SPEC-2026-09-25 section A): the rules of the
// emailed 6-digit sign-in code. Routes: src/routes/auth.ts (POST /api/auth/code,
// POST /api/auth/code/verify). Mail: sendSignInCode in src/lib/email.ts.
import { safeEqual, sha256Hex } from "./crypto";
import { MAIL_DAY, type MailCaps } from "./ratelimit";

export const CODE_RULES = {
  digits: 6,
  /** Minutes a code works. */
  ttlMinutes: 15,
  /** Wrong tries before the code is dead. */
  maxTries: 5,
  /** Seconds between two codes to one address. */
  resendAfterS: 60,
} as const;

/** A uniform 6-digit code, "000000" to "999999" (rejection sampling: no modulo bias). */
export function newCode(): string {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0]! < limit) return String(buf[0]! % 1_000_000).padStart(CODE_RULES.digits, "0");
  }
}

/** What is stored: SHA-256 of the code, the address and the Worker secret CODE_PEPPER. */
export function codeHash(pepper: string, email: string, code: string): Promise<string> {
  return sha256Hex(`${code}:${email}:${pepper}`);
}

/**
 * The one place that decides whether this request is a test request: the code comes
 * back in the body and the x-test-* headers below are read. True only when the Worker
 * has TEST_MAGIC_BYPASS (the test Worker; never set on the live Worker) AND the request's
 * `x-test-bypass` header equals it. On the live Worker this is always false, whatever
 * the request sends (test/unit/part-a.test.ts proves it).
 */
export function isTestRequest(workerBypass: string | undefined, header: string | null | undefined): boolean {
  if (!workerBypass || !header) return false;
  return safeEqual(header, workerBypass);
}

export type TestKnobs = {
  /** Seconds the code works (x-test-code-ttl, 0..900). 0: already expired. */
  ttlS: number;
  /** Seconds before another code may be sent (x-test-resend-after, 0..60). */
  resendAfterS: number;
  /** Count this send toward BH-12 like a real email (x-test-count-email: 1). */
  countEmail: boolean;
  /**
   * R1-2: the day's email allowance this send counts against, or null (not counted). Real
   * sends: the real caps. A test request is counted only with `x-test-mail-caps:
   * "<name> <perDay> <perIp> [<perIpHour>]"`, in counters of its own name, so a suite run can prove the
   * caps with small numbers and never touch the real counts or another run's.
   */
  mailCaps: MailCaps | null;
};

export const REAL_CAPS: MailCaps = { ns: "", perDay: MAIL_DAY.perDay, perIp: MAIL_DAY.perIp, perIpHour: MAIL_DAY.perIpHour };

export const REAL_KNOBS: TestKnobs = { ttlS: CODE_RULES.ttlMinutes * 60, resendAfterS: CODE_RULES.resendAfterS, countEmail: true, mailCaps: REAL_CAPS };

/**
 * "run42 3 2" → { ns: "t:run42:", perDay: 3, perIp: 2, perIpHour: 4 (the real one) };
 * "run42 3 2 1" sets perIpHour to 1 (R2-4); anything else → null.
 */
export function testMailCaps(v: string | null): MailCaps | null {
  const m = v?.trim().match(/^([A-Za-z0-9_-]{1,40}) (\d{1,3}) (\d{1,3})(?: (\d{1,3}))?$/);
  if (!m) return null;
  return { ns: `t:${m[1]}:`, perDay: Number(m[2]), perIp: Number(m[3]), perIpHour: m[4] === undefined ? MAIL_DAY.perIpHour : Number(m[4]) };
}

function intIn(v: string | null, lo: number, hi: number, dflt: number): number {
  if (v === null || !/^\d{1,4}$/.test(v.trim())) return dflt;
  return Math.min(hi, Math.max(lo, Number(v.trim())));
}

/**
 * The rules for this send. A real request always gets REAL_KNOBS. A test request (see
 * isTestRequest) is not counted toward BH-12 unless it says so (no mail leaves the test
 * Worker), and may shorten the code's life or the 60 s wait, so the suite and the e2e
 * specs can check "expired" and "resend" without waiting.
 */
export function knobsFor(test: boolean, headers: { get(name: string): string | null }): TestKnobs {
  if (!test) return REAL_KNOBS;
  return {
    ttlS: intIn(headers.get("x-test-code-ttl"), 0, REAL_KNOBS.ttlS, REAL_KNOBS.ttlS),
    resendAfterS: intIn(headers.get("x-test-resend-after"), 0, REAL_KNOBS.resendAfterS, REAL_KNOBS.resendAfterS),
    countEmail: headers.get("x-test-count-email") === "1",
    mailCaps: testMailCaps(headers.get("x-test-mail-caps")),
  };
}

/** Seconds still to wait before a new code to this address (0: may send now). */
export function resendWait(lastSentIso: string | null | undefined, gapS: number, now: number): number {
  if (!lastSentIso) return 0;
  const t = Date.parse(lastSentIso);
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.ceil((t + gapS * 1000 - now) / 1000));
}

export function codeSubject(code: string): string {
  return `${code} is your Confidence code`;
}

export function codeText(code: string): string {
  return (
    `Your Confidence sign-in code is ${code}\n\n` +
    `Type it on the page where you asked for it. It works once and for ${CODE_RULES.ttlMinutes} minutes.\n\n` +
    `If you did not ask for this, ignore this email.`
  );
}
