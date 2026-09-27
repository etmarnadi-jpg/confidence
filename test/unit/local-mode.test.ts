// Release 2 (27 Sep 2026): the local copy's guards. The API suite with --local and the e2e
// specs with E2E_LOCAL=1 reach only the LOCAL test D1, only for a local address, and never
// write PROGRESS.md or the live /status; without the switch nothing changes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { APP_DIR } from "../../ops/wrangler.mjs";
import { isLocalUrl, localEnv } from "../../ops/local.mjs";

const suite = join(APP_DIR, "test", "api.test.ts");
const run = (...args: string[]) => spawnSync(process.execPath, [suite, ...args], { cwd: APP_DIR, encoding: "utf8", timeout: 30_000 });

test("local mode: which addresses count as the local copy", () => {
  for (const u of ["http://127.0.0.1:8799", "http://localhost:8799/", "http://127.0.0.1:8799/api/health"]) assert.ok(isLocalUrl(u), u);
  for (const u of ["https://confidence-test.ethannikhil661.workers.dev", "https://confidence.etmarnadi.workers.dev", "http://127.0.0.1.evil.example:8799", "not a url"]) assert.equal(isLocalUrl(u), false, u);
});

test("local mode: wrangler runs with no Cloudflare token", () => {
  const env = localEnv({ CLOUDFLARE_API_TOKEN: "x", CLOUDFLARE_ACCOUNT_ID: "y", PATH: "/bin" });
  assert.equal(env.CLOUDFLARE_API_TOKEN, undefined);
  assert.equal(env.CLOUDFLARE_ACCOUNT_ID, undefined);
  assert.equal(env.PATH, "/bin");
});

test("local mode: the suite refuses the wrong pairs before any request", () => {
  let r = run("--local", "--url", "https://confidence-test.ethannikhil661.workers.dev");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--local runs only against the local copy/);
  r = run("--url", "http://127.0.0.1:1");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /needs --local/);
  r = run("--local", "--write-live", "--url", "http://127.0.0.1:1");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /never writes/);
});

test("local mode: the suite's D1 and log paths", () => {
  const src = readFileSync(suite, "utf8");
  assert.match(src, /const WRITE = !LOCAL && /, "--local never writes");
  assert.match(src, /if \(toLocal\) return localD1\(sql\);/, "TEST D1 queries go to the local D1");
  assert.match(src, /if \(LOCAL && !toLocal && !\/\^\\s\*SELECT\\b\/i\.test\(sql\)\) throw/, "a remote query from --local may only read");
  assert.match(src, /if \(LOCAL\) return loggedD1CountLocal\(/, "the request log comes from the local Worker's output");
});

test("local mode: the e2e config pairs E2E_LOCAL with a local address", () => {
  const cfg = join(APP_DIR, "web", "playwright.config.ts");
  const src = readFileSync(cfg, "utf8");
  assert.match(src, /E2E_LOCAL=1 runs only against/);
  assert.match(src, /a local E2E_BASE_URL needs E2E_LOCAL=1/);
  const d1 = readFileSync(join(APP_DIR, "web", "e2e", "d1.ts"), "utf8");
  assert.match(d1, /if \(E2E_LOCAL\) return localD1\(sql\);/);
});
