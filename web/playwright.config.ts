// `npm run e2e` (in web/): the Playwright specs in e2e/ against the TEST Worker.
// E2E_BASE_URL may point at another test deployment; the live Worker is refused
// (the test bypass exists only on the test Worker).
import { defineConfig } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "https://confidence-test.etmarnadi.workers.dev";
if (/\/\/confidence\.etmarnadi\.workers\.dev/.test(base)) throw new Error("e2e runs only against the test Worker");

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
