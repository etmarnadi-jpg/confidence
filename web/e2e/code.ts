// Part A (26 Sep 2026): the e2e helper for the emailed 6-digit sign-in code (it replaced
// e2e/magic.ts, now in attic/sign-in-link-2026-09-26/). It intercepts the PAGE's own
// POST /api/auth/code with page.route, adds the x-test-bypass header (and, when asked, the
// test Worker's x-test-code-ttl / x-test-resend-after), lets the request go on to the test
// Worker, and resolves with the `code` from that response, so the code carries whatever the
// page sent (quiz answers, a friend's invite).
// The bypass value is read here, in the test runner, from the secrets folder at the moment
// of use. It never goes into page code, the bundle, a log or a report.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { APIRequestContext, Page } from "@playwright/test";

export function bypassValue(): string {
  return readFileSync(join(homedir(), "ethan", "secrets", "test-magic-bypass"), "utf8").trim();
}

const SEND = "**/api/auth/code";

/**
 * The `auth` rate-limit bucket (src/lib/ratelimit.ts): POST /api/auth/code, /api/auth/code/verify
 * and /api/auth/login count 10 a minute per IP, in FIXED 60 s windows (whole UTC minutes) kept
 * in the D1. The e2e specs all run from this one IP, one after another, so a sign-in that
 * starts late in a minute another spec already used gets a 429 on its 11th request (the
 * release check, 26 Sep 2026: phase-c-screens after part-d and part-e). Fix 1: every sign-in
 * starts in a fresh window. The Spark's clock is NTP-synced; the 1.5 s margin covers the
 * rest. The one place this is done: pageCode and apiSignIn below call it.
 */
export const AUTH_PER_MINUTE = 10;
export async function freshAuthMinute(): Promise<void> {
  const ms = 60_000 - (Date.now() % 60_000) + 1500;
  await new Promise((r) => setTimeout(r, ms));
}

export type CodeOptions = {
  /** Seconds the code works (default: the real 15 minutes). */
  ttl?: number;
  /** Seconds before another code may be sent (default 0 in tests; 60 is the real rule). */
  resendAfter?: number;
  /**
   * true = this send continues a sign-in that already started in a fresh window (a new code
   * after five wrong tries, a second send after a failed one), so no wait. Default: wait for
   * a fresh window first.
   */
  sameMinute?: boolean;
};

function testHeaders(o: CodeOptions): Record<string, string> {
  const h: Record<string, string> = { "x-test-bypass": bypassValue(), "x-test-resend-after": String(o.resendAfter ?? 0) };
  if (o.ttl !== undefined) h["x-test-code-ttl"] = String(o.ttl);
  return h;
}

/** "429 rate_limited" from an API answer (the error code of the body, when there is one). */
async function said(status: number, body: () => Promise<string>): Promise<string> {
  const text = await body().catch(() => "");
  let code = "";
  try {
    code = (JSON.parse(text) as { error?: { code?: string } }).error?.code ?? "";
  } catch {
    /* not JSON */
  }
  return `${status}${code ? ` ${code}` : ""}`;
}

/**
 * Runs `action` (the click that makes the page send its code) with the interception in
 * place, and resolves with the 6-digit code of the page's request. Waits for a fresh
 * rate-limit window first (unless `sameMinute`); the page's request must be answered
 * within 30 s, or this fails saying so (Fix 1: no wait here can hang).
 */
export async function pageCode(page: Page, action: () => Promise<void>, o: CodeOptions = {}): Promise<string> {
  if (!o.sameMinute) await freshAuthMinute();
  await page.route(SEND, async (route) => {
    const req = route.request();
    if (req.method() !== "POST") return route.continue();
    await route.continue({ headers: { ...req.headers(), ...testHeaders(o) } });
  });
  try {
    const answer = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/auth/code" && r.request().method() === "POST", { timeout: 30_000 });
    answer.catch(() => undefined); // read below; a click that fails first must not leave it unhandled
    await action();
    const res = await answer.catch((err: Error) => {
      throw new Error(`sign-in code: waited 30 s for the answer to the page's POST /api/auth/code and got none (page at ${page.url()}): ${err.message.split("\n")[0]}`);
    });
    if (res.status() !== 200) throw new Error(`sign-in code: POST /api/auth/code answered ${await said(res.status(), () => res.text())} (page at ${page.url()})`);
    const body = (await res.json()) as { code?: string };
    if (!body.code || !/^\d{6}$/.test(body.code)) throw new Error("sign-in code: POST /api/auth/code answered 200 with no code (bypass refused?)");
    return body.code;
  } finally {
    await page.unroute(SEND);
  }
}

/**
 * Signs `email` in through the API of a browser context (sets its sid cookie); returns the
 * user. Waits for a fresh rate-limit window first; each request has 30 s.
 */
export async function apiSignIn(request: APIRequestContext, email: string, extra: Record<string, unknown> = {}): Promise<{ id: string; email: string }> {
  await freshAuthMinute();
  const sent = await request.post("/api/auth/code", { data: { email, ...extra }, headers: testHeaders({}), timeout: 30_000 });
  if (sent.status() !== 200) throw new Error(`apiSignIn: POST /api/auth/code answered ${await said(sent.status(), () => sent.text())}`);
  const { code } = (await sent.json()) as { code: string };
  const v = await request.post("/api/auth/code/verify", { data: { email, code }, timeout: 30_000 });
  if (v.status() !== 200) throw new Error(`apiSignIn: POST /api/auth/code/verify answered ${await said(v.status(), () => v.text())}`);
  return ((await v.json()) as { user: { id: string; email: string } }).user;
}
