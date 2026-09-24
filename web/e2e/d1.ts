// The TEST D1 from an e2e spec (never the live one): reads, and the fix round's
// "mock clock" for the 5-minute XP rules (FULL-BUILD-SPEC 8.33).
// Since 24 Sep 2026 the test D1 is on the test Cloudflare account: ops/wrangler.mjs gives
// every `--env test` call secrets/cloudflare-api-token-test (read now, never printed).
import { execFileSync } from "node:child_process";
import { APP_DIR, WRANGLER_BIN, wranglerEnv } from "../../ops/wrangler.mjs";

export function testD1(sql: string): Array<Record<string, unknown>> {
  const args = ["d1", "execute", "confidence-test", "--remote", "--env", "test", "--json", "--command", sql];
  const out = execFileSync(WRANGLER_BIN, args, {
    cwd: APP_DIR,
    env: wranglerEnv(args),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 120_000,
  });
  return JSON.parse(out.slice(out.indexOf("[")))[0]?.results ?? [];
}

/**
 * 8.33: a workout pays XP after 5 minutes and a focus break after 5 minutes of focus.
 * Instead of waiting, the row's start moves back `seconds` in the TEST D1.
 */
export function startedAgo(table: "workouts" | "focus_sessions", id: string, seconds: number) {
  const safe = id.replace(/[^A-Z0-9]/g, "");
  testD1(`UPDATE ${table} SET started_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${Math.round(seconds)} seconds') WHERE id = '${safe}'`);
}
