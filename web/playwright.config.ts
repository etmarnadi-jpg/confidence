// `npm run e2e` (in web/): the Playwright specs in e2e/ against the TEST Worker.
// E2E_BASE_URL may point at another test deployment; the live Worker is refused
// (the test bypass exists only on the test Worker).
import { defineConfig } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "https://confidence-test.ethannikhil661.workers.dev";
// Fix round 1 (R1-29): any letter case (a host name is not case-sensitive).
const LIVE = /\/\/confidence\.etmarnadi\.workers\.dev/i;
if (LIVE.test(base)) throw new Error("e2e runs only against the test Worker");
// The first test Worker (on the live account) is retired since 24 Sep 2026: the specs read
// and change the TEST D1 on the test account, which is not that Worker's database.
if (/\/\/confidence-test\.etmarnadi\.workers\.dev/i.test(base)) throw new Error("the old test Worker is retired: use https://confidence-test.ethannikhil661.workers.dev");
// Release 2 (27 Sep 2026): the local copy on the Spark. E2E_LOCAL=1 sends the specs' D1 queries
// (e2e/d1.ts) to the LOCAL test D1, so it goes only with a local address, and a local address
// only with E2E_LOCAL=1 (else the specs would change the remote test D1 for a local Worker).
const localHost = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(base);
if (process.env.E2E_LOCAL === "1" && !localHost) throw new Error("E2E_LOCAL=1 runs only against http://127.0.0.1:<port>");
if (localHost && process.env.E2E_LOCAL !== "1") throw new Error("a local E2E_BASE_URL needs E2E_LOCAL=1 (its D1 is the local one)");

// The two 25-minute focus sessions (e2e/phase-d-focus.spec.ts, ~30 min) run only
// when that file is named: `npx playwright test e2e/phase-d-focus.spec.ts` or
// `npm run e2e:focus`. The env var set here reaches the worker processes too.
if (process.argv.some((a) => a.includes("phase-d-focus"))) process.env.E2E_FOCUS = "1";
// The Phase G screenshot manifest (e2e/shots.spec.ts, ~40 min) runs only when named:
// `npm run shots`.
if (process.argv.some((a) => a.includes("shots.spec"))) process.env.E2E_SHOTS = "1";

export default defineConfig({
  testDir: "e2e",
  testIgnore: [...(process.env.E2E_FOCUS ? [] : ["**/phase-d-focus.spec.ts"]), ...(process.env.E2E_SHOTS ? [] : ["**/shots.spec.ts"])],
  timeout: 15 * 60_000,
  expect: { timeout: 20_000 },
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  outputDir: "e2e-results",
  use: { baseURL: base, viewport: { width: 390, height: 844 }, trace: "off", screenshot: "off" },
});
