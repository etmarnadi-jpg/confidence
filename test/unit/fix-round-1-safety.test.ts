// Fix round 1 (27 Sep 2026, BUGHUNT-2026-09-26-round-1.md), R1-12, R1-29, R1-30: the API suite never writes live by default, the e2e live guard ignores letter case, the sign-in code hash and check, no test bypass in the live vars.
// The whole Worker app on an in-memory D1 (fix-round-1-harness.ts); the API suite
// (test/api.test.ts, "fix round 1") checks the same on the test Worker where it can.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { APP_DIR, PEPPER, fakeD1, load, req, signUp, testEnv } from "./fix-round-1-harness.ts";

const m = await load("fix-round-1-safety");

test("R1-12: npm run test:api never writes the live D1 by default", () => {
  const pkg = JSON.parse(readFileSync(join(APP_DIR, "package.json"), "utf8"));
  assert.match(pkg.scripts["test:api"], /--no-write\b/);
  const src = readFileSync(join(APP_DIR, "test", "api.test.ts"), "utf8");
  // Release 2: `!LOCAL && ` in front (the local copy never writes; test/unit/local-mode.test.ts).
  assert.match(src, /const WRITE = (!LOCAL && )?process\.argv\.includes\("--write-live"\) && !process\.argv\.includes\("--no-write"\);/);
  assert.doesNotMatch(src, /VALUES \('status_line', '\$\{statusLine\}'/, "the status line is never pasted into SQL unescaped");
});

test("R1-29: the e2e guard refuses the live address in any letter case", async () => {
  const src = readFileSync(join(APP_DIR, "web", "playwright.config.ts"), "utf8");
  const m1 = src.match(/const LIVE = (\/.+\/[a-z]*);/);
  assert.ok(m1, "the guard's pattern");
  const re = new Function(`return ${m1![1]}`)() as RegExp;
  for (const u of ["https://confidence.etmarnadi.workers.dev", "https://Confidence.Etmarnadi.Workers.dev/", "HTTPS://CONFIDENCE.ETMARNADI.WORKERS.DEV"]) assert.ok(re.test(u), u);
  assert.ok(!re.test("https://confidence-test.ethannikhil661.workers.dev"));
});

test("R1-30: the stored hash needs the pepper; the check is constant time; the live vars have no test bypass", async () => {
  const { createHash } = await import("node:crypto");
  const sha = (s: string) => createHash("sha256").update(s).digest("hex");
  const h = await m.codeHash(PEPPER, "a@example.test", "123456");
  assert.equal(h, sha(`123456:a@example.test:${PEPPER}`), "SHA-256 of code, email and pepper");
  assert.notEqual(h, sha("123456:a@example.test:"), "without the pepper the hash differs");
  assert.notEqual(h, await m.codeHash("another-pepper", "a@example.test", "123456"));
  const auth = readFileSync(join(APP_DIR, "src", "routes", "auth.ts"), "utf8");
  assert.match(auth, /if \(!safeEqual\(hash, row\.code_hash\)\)/, "the code is compared with safeEqual");
  assert.doesNotMatch(auth, /hash\s*[!=]==?\s*row\.code_hash|row\.code_hash\s*[!=]==?\s*hash/, "never with a plain comparison");
  const toml = readFileSync(join(APP_DIR, "wrangler.toml"), "utf8");
  // Everything before [env.test] is the live Worker; its settings lines (not the comments)
  // never name the bypass (it is a test Worker secret, never a var).
  const live = toml.split(/^\[env\./m)[0]!.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
  assert.match(live, /^\[vars\]$/m);
  assert.doesNotMatch(live, /TEST_MAGIC_BYPASS/, "the live [vars] never carry the test bypass");
});

test("R1-28: no framing: the Worker's answers and the pages (web/public/_headers) say DENY / frame-ancestors 'none'", async () => {
  const { d1 } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  for (const path of ["/api/legal/terms", "/api/nope"]) {
    const r = await req(m, env, "GET", path, { bypass: false });
    assert.equal(r.headers.get("x-frame-options"), "DENY", path);
    assert.equal(r.headers.get("content-security-policy"), "frame-ancestors 'none'", path);
  }
  const h = readFileSync(join(APP_DIR, "web", "public", "_headers"), "utf8");
  assert.match(h, /^\/\*\n {2}X-Frame-Options: DENY\n {2}Content-Security-Policy: frame-ancestors 'none'$/m);
  const vite = readFileSync(join(APP_DIR, "web", "vite.config.ts"), "utf8");
  assert.match(vite, /p !== "\/_headers"/, "the service worker never precaches _headers (it is not served)");
});
