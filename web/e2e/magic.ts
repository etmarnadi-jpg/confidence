// The Phase C test helper (FULL-BUILD-SPEC §4 Phase C). It intercepts the PAGE's
// own POST /api/auth/magic-link with page.route, adds the x-test-bypass header and
// lets the request go on to the test Worker, then returns `verify_url` from that
// response, so the link carries the quiz answers the page sent.
// The bypass value is read here, in the test runner, from the secrets folder at the
// moment of use. It never goes into page code, the bundle, a log or a report.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Page } from "@playwright/test";

function bypassValue(): string {
  return readFileSync(join(homedir(), "ethan", "secrets", "test-magic-bypass"), "utf8").trim();
}

const LINK = "**/api/auth/magic-link";

/**
 * Runs `action` (the click that makes the page send its sign-in link) with the
 * interception in place, and resolves with the verify_url of the page's request.
 */
export async function magicLink(page: Page, action: () => Promise<void>): Promise<string> {
  await page.route(LINK, async (route) => {
    const req = route.request();
    if (req.method() !== "POST") return route.continue();
    await route.continue({ headers: { ...req.headers(), "x-test-bypass": bypassValue() } });
  });
  try {
    const answer = page.waitForResponse((r) => r.url().endsWith("/api/auth/magic-link") && r.request().method() === "POST", { timeout: 30_000 });
    await action();
    const res = await answer;
    if (res.status() !== 200) throw new Error(`magic-link answered ${res.status()}`);
    const body = (await res.json()) as { verify_url?: string };
    if (!body.verify_url) throw new Error("magic-link gave no verify_url (bypass refused?)");
    return body.verify_url;
  } finally {
    await page.unroute(LINK);
  }
}
