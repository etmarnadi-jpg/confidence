// The local copy (Release 2, 27 Sep 2026): the test Worker (`[env.test]`) run on the Spark by
// `wrangler dev --local`, with a LOCAL D1 (a SQLite file under .wrangler/local-test) and the
// models straight from the gateway on 127.0.0.1:8084. Nothing here talks to Cloudflare.
//
//   node ops/local.mjs setup   → .dev.vars from ~/ethan/secrets (chmod 600, never printed),
//                                every migration + test/seed-test.sql into the local D1,
//                                settings.llm_base_url = http://127.0.0.1:8084
//   node ops/local.mjs start   → builds web/dist-test, starts the local Worker on
//                                http://localhost:8799 (LOCAL_PORT to change; it listens on
//                                127.0.0.1 only), memory-capped
//                                (8 GB), output in log/local-worker.log, its PID in
//                                log/local-worker.pid; waits for /api/health
//   node ops/local.mjs stop    → stops that Worker by its exact PID (and the workerd it started)
//   node ops/local.mjs sql "<SQL>"  → one statement on the local D1 (prints JSON)
//
// The API suite (`node test/api.test.ts --local --url http://localhost:8799`) and the e2e specs
// (`E2E_LOCAL=1 E2E_BASE_URL=http://localhost:8799 npm run e2e`) use `localD1()` below instead of
// `wrangler d1 execute --remote`. Every call here runs wrangler WITHOUT any Cloudflare token, so
// a slip can never reach the test or the live D1.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { APP_DIR, WRANGLER_BIN } from "./wrangler.mjs";

export const LOCAL_PORT = Number(process.env.LOCAL_PORT || 8799);
// `localhost`, not `127.0.0.1`, in the address (the Worker still listens on 127.0.0.1 only):
// the Worker's `sid` cookie is Secure, and Playwright's API requests (ctx.request) send a
// Secure cookie over plain http only to `localhost` (measured 27 Sep 2026: 401 on
// 127.0.0.1, 200 on localhost; the browser itself sends it to both).
export const LOCAL_URL = `http://localhost:${LOCAL_PORT}`;
export const LOCAL_PERSIST = join(APP_DIR, ".wrangler", "local-test");
export const LOCAL_LOG = join(APP_DIR, "log", "local-worker.log");
export const LOCAL_PID = join(APP_DIR, "log", "local-worker.pid");
const GATEWAY = "http://127.0.0.1:8084";
const SECRETS = join(homedir(), "ethan", "secrets");

/** True only for http(s)://127.0.0.1:<port> or http(s)://localhost:<port>: the local copy. */
export function isLocalUrl(url) {
  try {
    const u = new URL(url);
    return (u.protocol === "http:" || u.protocol === "https:") && (u.hostname === "127.0.0.1" || u.hostname === "localhost");
  } catch {
    return false;
  }
}

/** The shell's environment without any Cloudflare token or account: wrangler can reach nothing remote. */
export function localEnv(base = process.env) {
  const env = { ...base };
  delete env.CLOUDFLARE_API_TOKEN;
  delete env.CLOUDFLARE_ACCOUNT_ID;
  delete env.CF_API_TOKEN;
  env.WRANGLER_SEND_METRICS = "false";
  return env;
}

function wranglerLocal(args, opts = {}) {
  if (!args.includes("--local") && args[0] === "d1") throw new Error("local mode: a d1 command without --local");
  if (args.includes("--remote")) throw new Error("local mode: --remote refused");
  return execFileSync(WRANGLER_BIN, args, {
    cwd: APP_DIR,
    env: localEnv(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 120_000,
    ...opts,
  });
}

/** One SQL text on the LOCAL test D1 → the first statement's rows. */
export function localD1(sql) {
  const out = wranglerLocal(["d1", "execute", "confidence-test", "--local", "--env", "test", "--persist-to", LOCAL_PERSIST, "--json", "--command", sql]);
  return JSON.parse(out.slice(out.indexOf("[")))[0]?.results ?? [];
}

function readSecret(name) {
  const p = join(SECRETS, name);
  if (!existsSync(p)) throw new Error(`missing secrets/${name}`);
  return readFileSync(p, "utf8").trim();
}

/** .dev.vars: the TEST Worker's secret names, values from ~/ethan/secrets. No mail keys. */
function writeDevVars() {
  // The TEST Worker's ADMIN_DASHBOARD_HASH has no file on the Spark (only its hash lives on
  // Cloudflare), so the local copy gets the hash of a random password nobody knows: the
  // owner dashboard answers the same "wrong password" way; the right-password checks stay
  // skipped (they need DASHBOARD_PASSWORD) exactly as on the test Worker.
  const salt = randomBytes(16);
  const dashHash = `pbkdf2-sha256$100000$${salt.toString("hex")}$${pbkdf2Sync(randomBytes(24).toString("hex"), salt, 100_000, 32, "sha256").toString("hex")}`;
  const vars = {
    LLM_API_KEY: readSecret("llm-api-key"),
    SESSION_SECRET: readSecret("test-session-secret"),
    ADMIN_TOKEN: readSecret("test-admin-token"),
    ADMIN_DASHBOARD_HASH: dashHash,
    TEST_MAGIC_BYPASS: readSecret("test-magic-bypass"),
    CODE_PEPPER: readSecret("confidence-code-pepper"),
    VAPID_PUBLIC_KEY: readSecret("vapid-public-key"),
    VAPID_PRIVATE_KEY: readSecret("vapid-private-key"),
  };
  const file = join(APP_DIR, ".dev.vars");
  writeFileSync(file, Object.entries(vars).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join("\n") + "\n", { mode: 0o600 });
  chmodSync(file, 0o600);
  console.log(`wrote .dev.vars (chmod 600): ${Object.keys(vars).join(", ")} (no RESEND_API_KEY, no GMAIL_SCRIPT_*)`);
}

function setup() {
  mkdirSync(join(APP_DIR, "log"), { recursive: true });
  writeDevVars();
  const out = wranglerLocal(["d1", "migrations", "apply", "confidence-test", "--local", "--env", "test", "--persist-to", LOCAL_PERSIST], { input: "y\n", stdio: ["pipe", "pipe", "pipe"] });
  const applied = new Set(out.split("\n").filter((l) => /\.sql.*✅/.test(l)).map((l) => l.match(/\d{4}_[\w-]+\.sql/)?.[0]).filter(Boolean));
  console.log(`migrations applied now (local): ${applied.size ? [...applied].join(", ") : "none waiting"}`);
  wranglerLocal(["d1", "execute", "confidence-test", "--local", "--env", "test", "--persist-to", LOCAL_PERSIST, "--file", "test/seed-test.sql"]);
  console.log("test/seed-test.sql applied (local)");
  const now = new Date().toISOString();
  localD1(`INSERT INTO settings (key, value, updated_at) VALUES ('llm_base_url', '${GATEWAY}', '${now}') ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`);
  const rows = localD1("SELECT (SELECT value FROM settings WHERE key = 'llm_base_url') AS llm, (SELECT COUNT(*) FROM d1_migrations) AS migrations, (SELECT COUNT(*) FROM exercises) AS exercises, (SELECT COUNT(*) FROM invite_codes WHERE code LIKE 'TEST-%') AS test_codes");
  console.log(`local D1: ${JSON.stringify(rows[0])}`);
}

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** The PIDs of every process under `pid` (children, grandchildren…), from /proc. */
export function descendants(pid) {
  const kids = new Map();
  for (const d of readdirSync("/proc")) {
    if (!/^\d+$/.test(d)) continue;
    try {
      const stat = readFileSync(`/proc/${d}/stat`, "utf8");
      const ppid = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]);
      if (!kids.has(ppid)) kids.set(ppid, []);
      kids.get(ppid).push(Number(d));
    } catch {
      /* gone */
    }
  }
  const out = [];
  const walk = (p) => {
    for (const k of kids.get(p) ?? []) {
      out.push(k);
      walk(k);
    }
  };
  walk(pid);
  return out;
}

async function start() {
  if (existsSync(LOCAL_PID) && pidAlive(Number(readFileSync(LOCAL_PID, "utf8")))) {
    console.log(`already running: PID ${readFileSync(LOCAL_PID, "utf8").trim()} on ${LOCAL_URL}`);
    return;
  }
  if (!existsSync(join(APP_DIR, ".dev.vars"))) throw new Error("no .dev.vars: run `node ops/local.mjs setup` first");
  if (!process.argv.includes("--no-build")) {
    const b = spawnSync(process.execPath, [join(APP_DIR, "ops", "build-web.mjs"), "--test"], { cwd: APP_DIR, stdio: "inherit" });
    if (b.status !== 0) throw new Error("build:web:test failed");
  }
  const log = openSync(LOCAL_LOG, "a");
  // A user scope capped at 8 GB (no swap), so the local Worker can never crowd the live services.
  const args = [
    "--user", "--scope", "--quiet", "-p", "MemoryMax=8G", "-p", "MemorySwapMax=0",
    WRANGLER_BIN, "dev", "--env", "test", "--local", "--ip", "127.0.0.1", "--port", String(LOCAL_PORT),
    "--persist-to", LOCAL_PERSIST, "--var", `APP_ORIGIN:${LOCAL_URL}`, "--show-interactive-dev-session=false", "--log-level", "log",
  ];
  const child = spawn("systemd-run", args, { cwd: APP_DIR, env: localEnv(), detached: true, stdio: ["ignore", log, log] });
  closeSync(log);
  child.unref();
  writeFileSync(LOCAL_PID, String(child.pid));
  console.log(`started the local Worker: PID ${child.pid}, ${LOCAL_URL}, log log/local-worker.log`);
  for (let i = 0; i < 90; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    try {
      const h = await fetch(`${LOCAL_URL}/api/health`);
      if (h.status === 200) {
        console.log(`health: ${await h.text()}`);
        return;
      }
    } catch {
      /* not up yet */
    }
    if (!pidAlive(child.pid)) throw new Error("the local Worker stopped; see log/local-worker.log");
  }
  throw new Error("the local Worker did not answer /api/health in 180 s");
}

async function stop() {
  if (!existsSync(LOCAL_PID)) {
    console.log("no log/local-worker.pid: nothing started by this script");
    return;
  }
  const pid = Number(readFileSync(LOCAL_PID, "utf8"));
  if (!pidAlive(pid)) {
    console.log(`PID ${pid} is not running`);
    return;
  }
  const all = [pid, ...descendants(pid)];
  console.log(`stopping PID ${pid} and the processes it started: ${all.slice(1).join(", ") || "none"}`);
  process.kill(pid, "SIGINT");
  for (let i = 0; i < 20 && all.some(pidAlive); i++) await new Promise((r) => setTimeout(r, 500));
  for (const p of all.filter(pidAlive)) {
    console.log(`still running after 10 s, SIGTERM: ${p}`);
    try {
      process.kill(p, "SIGTERM");
    } catch {
      /* gone */
    }
  }
  await new Promise((r) => setTimeout(r, 2000));
  const left = all.filter(pidAlive);
  console.log(left.length ? `STILL RUNNING: ${left.join(", ")}` : `stopped: ${all.join(", ")}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cmd = process.argv[2];
  try {
    if (cmd === "setup") setup();
    else if (cmd === "start") await start();
    else if (cmd === "stop") await stop();
    else if (cmd === "sql") console.log(JSON.stringify(localD1(process.argv[3] ?? "SELECT 1 AS one"), null, 1));
    else {
      console.error("usage: node ops/local.mjs setup | start [--no-build] | stop | sql \"<SQL>\"");
      process.exit(2);
    }
  } catch (err) {
    console.error(String(err?.message || err).replace(/[A-Za-z0-9_-]{32,}/g, "…"));
    process.exit(1);
  }
}
