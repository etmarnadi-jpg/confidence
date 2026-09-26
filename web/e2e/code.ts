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

export type CodeOptions = {
  /** Seconds the code works (default: the real 15 minutes). */
  ttl?: number;
  /** Seconds before another code may be sent (default 0 in tests; 60 is the real rule). */
  resendAfter?: number;
};

function testHeaders(o: CodeOptions): Record<string, string> {
  const h: Record<string, string> = { "x-test-bypass": bypassValue(), "x-test-resend-after": String(o.resendAfter ?? 0) };
  if (o.ttl !== undefined) h["x-test-code-ttl"] = String(o.ttl);
  return h;
}

/**
 * Runs `action` (the click that makes the page send its code) with the interception in
 * place, and resolves with the 6-digit code of the page's request.
 */
export async function pageCode(page: Page, action: () => Promise<void>, o: CodeOptions = {}): Promise<string> {
  await page.route(SEND, async (route) => {
    const req = route.request();
    if (req.method() !== "POST") return route.continue();
    await route.continue({ headers: { ...req.headers(), ...testHeaders(o) } });
  });
  try {
    const answer = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/auth/code" && r.request().method() === "POST", { timeout: 30_000 });
    await action();
    const res = await answer;
    if (res.status() !== 200) throw new Error(`POST /api/auth/code answered ${res.status()}`);
    const body = (await res.json()) as { code?: string };
    if (!body.code || !/^\d{6}$/.test(body.code)) throw new Error("POST /api/auth/code gave no code (bypass refused?)");
    return body.code;
  } finally {
    await page.unroute(SEND);
  }
}

/** Signs `email` in through the API of a browser context (sets its sid cookie); returns the user. */
export async function apiSignIn(request: APIRequestContext, email: string, extra: Record<string, unknown> = {}): Promise<{ id: string; email: string }> {
  const sent = await request.post("/api/auth/code", { data: { email, ...extra }, headers: testHeaders({}) });
  if (sent.status() !== 200) throw new Error(`POST /api/auth/code answered ${sent.status()}`);
  const { code } = (await sent.json()) as { code: string };
  const v = await request.post("/api/auth/code/verify", { data: { email, code } });
  if (v.status() !== 200) throw new Error(`POST /api/auth/code/verify answered ${v.status()}`);
  return ((await v.json()) as { user: { id: string; email: string } }).user;
}
