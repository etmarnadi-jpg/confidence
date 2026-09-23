// R1 backfill, run ONCE per database after migration 0010 (no GET ever writes):
// for every user, the latest confidence_history row gets `looks` from their quiz
// answers (looksFromQuiz). Older rows stay NULL; the API returns null for them.
//   node ops/backfill-looks.ts --env test    → the test D1 (confidence-test)
//   node ops/backfill-looks.ts               → the live D1 (confidence)
// Safe to run again: only rows whose looks is still NULL are written.
// The Cloudflare token is read from the secrets folder at the moment of use, never printed.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { looksFromQuiz } from "../src/lib/score.ts";

const APP_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const test = process.argv.includes("--env") && process.argv[process.argv.indexOf("--env") + 1] === "test";
const db = test ? "confidence-test" : "confidence";

function wrangler(args: string[]): string {
  const env = { ...process.env };
  if (!env.CLOUDFLARE_API_TOKEN) {
    const p = join(homedir(), "ethan", "secrets", "cloudflare-api-token");
    if (!existsSync(p)) throw new Error("missing secrets/cloudflare-api-token");
    env.CLOUDFLARE_API_TOKEN = readFileSync(p, "utf8").trim();
  }
  return execFileSync(join(APP_DIR, "node_modules", ".bin", "wrangler"), ["d1", "execute", db, "--remote", ...(test ? ["--env", "test"] : []), ...args], {
    cwd: APP_DIR,
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 120_000,
  });
}
const query = (sql: string): any[] => {
  const out = wrangler(["--json", "--command", sql]);
  return JSON.parse(out.slice(out.indexOf("[")))[0]?.results ?? [];
};

const users = Number(query("SELECT COUNT(*) AS n FROM users")[0]?.n ?? 0);
const rows = query(
  `SELECT ch.id, ch.user_id, ch.week_start,
          (SELECT answer FROM quiz_answers qa WHERE qa.user_id = ch.user_id AND qa.question_key = 'style_confidence') AS style,
          (SELECT answer FROM quiz_answers qa WHERE qa.user_id = ch.user_id AND qa.question_key = 'posture') AS posture
     FROM confidence_history ch
    WHERE ch.week_start = (SELECT MAX(c2.week_start) FROM confidence_history c2 WHERE c2.user_id = ch.user_id)
      AND ch.looks IS NULL`,
);
const parse = (s: unknown) => {
  try {
    return typeof s === "string" ? JSON.parse(s) : undefined;
  } catch {
    return undefined;
  }
};
const idOk = (s: string) => /^[0-9A-Za-z]+$/.test(s);
const updates = rows
  .filter((r) => idOk(String(r.id)))
  .map((r) => ({ id: String(r.id), looks: looksFromQuiz({ style_confidence: parse(r.style), posture: parse(r.posture) }) }));

let written = 0;
if (updates.length) {
  const dir = mkdtempSync(join(tmpdir(), "backfill-looks-"));
  const file = join(dir, "backfill.sql");
  writeFileSync(file, updates.map((u) => `UPDATE confidence_history SET looks = ${u.looks} WHERE id = '${u.id}' AND looks IS NULL;`).join("\n") + "\n");
  try {
    wrangler(["--file", file, "--yes"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  written = updates.length;
}
const withHistory = Number(query("SELECT COUNT(DISTINCT user_id) AS n FROM confidence_history")[0]?.n ?? 0);
const nullLatest = Number(
  query(
    `SELECT COUNT(*) AS n FROM confidence_history ch
      WHERE ch.week_start = (SELECT MAX(c2.week_start) FROM confidence_history c2 WHERE c2.user_id = ch.user_id) AND ch.looks IS NULL`,
  )[0]?.n ?? 0,
);
console.log(`backfill-looks ${db}: ${users} users, ${withHistory} with a confidence history, ${rows.length} latest rows without looks, ${written} written, ${nullLatest} latest rows still without looks`);
