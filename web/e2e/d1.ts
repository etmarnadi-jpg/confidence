// The TEST D1 from an e2e spec (never the live one): reads, and the fix round's
// "mock clock" for the 5-minute XP rules (FULL-BUILD-SPEC 8.33).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const APP = fileURLToPath(new URL("../..", import.meta.url));
const secret = (name: string) => readFileSync(join(homedir(), "ethan", "secrets", name), "utf8").trim();

export function testD1(sql: string): Array<Record<string, unknown>> {
  const env = { ...process.env };
  if (!env.CLOUDFLARE_API_TOKEN) env.CLOUDFLARE_API_TOKEN = secret("cloudflare-api-token");
  const out = execFileSync(join(APP, "node_modules", ".bin", "wrangler"), ["d1", "execute", "confidence-test", "--remote", "--env", "test", "--json", "--command", sql], {
    cwd: APP,
    env,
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
