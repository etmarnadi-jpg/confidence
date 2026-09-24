// wrangler with the right Cloudflare token (24 Sep 2026: the test Worker moved to its
// own Cloudflare account, so the free D1 write quota of the live account is never
// spent by tests).
//
//   node ops/wrangler.mjs <wrangler args>        → any call with `--env test` gets
//                                                   secrets/cloudflare-api-token-test,
//                                                   every other call secrets/cloudflare-api-token
//
// The npm scripts, the API suite, the e2e specs and ops/backfill-looks.ts all go through
// `wranglerEnv()` below. The token is read from the file at the moment of the call and
// only ever put in the child's environment: never printed, logged or passed as an
// argument. A CLOUDFLARE_API_TOKEN already in the shell is ignored (it could belong to
// the other account). wrangler.toml pins [env.test] to the test account, so a test
// command with the live token fails instead of reaching the old test Worker.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const APP_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
export const WRANGLER_BIN = join(APP_DIR, "node_modules", ".bin", "wrangler");

/** True when the wrangler arguments name the test environment (`--env test` or `--env=test`, `-e test`). */
export function isTestEnv(args) {
  for (let i = 0; i < args.length; i++) {
    if ((args[i] === "--env" || args[i] === "-e") && args[i + 1] === "test") return true;
    if (args[i] === "--env=test") return true;
  }
  return false;
}

/** The token for one account, read now. `test` = the test account. */
export function cfToken(test) {
  const name = test ? "cloudflare-api-token-test" : "cloudflare-api-token";
  const p = join(homedir(), "ethan", "secrets", name);
  if (!existsSync(p)) throw new Error(`missing secrets/${name}`);
  return readFileSync(p, "utf8").trim();
}

/** A copy of `base` with CLOUDFLARE_API_TOKEN set for these wrangler arguments. */
export function wranglerEnv(args, base = process.env) {
  const env = { ...base };
  delete env.CLOUDFLARE_ACCOUNT_ID;
  env.CLOUDFLARE_API_TOKEN = cfToken(isTestEnv(args));
  return env;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  let env;
  try {
    env = wranglerEnv(args);
  } catch (err) {
    console.error(String(err.message || err));
    process.exit(2);
  }
  const r = spawnSync(WRANGLER_BIN, args, { cwd: process.cwd(), env, stdio: "inherit" });
  if (r.error) {
    console.error(`wrangler did not start: ${r.error.message}`);
    process.exit(1);
  }
  process.exit(r.status ?? 1);
}
