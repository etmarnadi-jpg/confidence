// `npm run e2e` (in web/): the Playwright specs in e2e/ against the TEST Worker.
// E2E_BASE_URL may point at another test deployment; the live Worker is refused
// (the test bypass exists only on the test Worker).
import { defineConfig } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "https://confidence-test.etmarnadi.workers.dev";
if (/\/\/confidence\.etmarnadi\.workers\.dev/.test(base)) throw new Error("e2e runs only against the test Worker");

export default defineConfig({
  testDir: "e2e",
  timeout: 15 * 60_000,
  expect: { timeout: 20_000 },
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  outputDir: "e2e-results",
  use: { baseURL: base, viewport: { width: 390, height: 844 }, trace: "off", screenshot: "off" },
});
