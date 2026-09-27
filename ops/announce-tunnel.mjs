// The Spark tells the app where its own models are.
//
// WHY THIS EXISTS. The Worker on Cloudflare reaches the two llama-servers on
// this machine through a Cloudflare quick tunnel. A quick tunnel needs no
// account, no domain and no sudo, and it has one weakness: the address it is
// handed changes every time the tunnel restarts. So the address is never
// typed into the Worker by hand. Every minute this reads the newest
// trycloudflare.com address out of the tunnel's own log and, when it differs
// from what the app was last told, writes it into the app's database as
// settings.llm_base_url. The Worker reads that row (30 s cache) on every
// model call, so a restarted tunnel heals itself with no deploy.
//
// It writes BOTH databases: the live one (`confidence`) and the test one
// (`confidence-test`), so the test Worker reaches the same Spark. Each has its
// own "last told" file; a database that failed is retried the next minute.
// Since 24 Sep 2026 the test database is on its own Cloudflare account, so each
// database carries its account and its token file (the test one is
// secrets/cloudflare-api-token-test).
//
// WHAT IT NEVER DOES. It never prints the Cloudflare token; the token is read
// off disk at the moment of the call and never put in the environment or the
// log. A failed write is logged and the run ends cleanly, so the next minute
// tries again.
//
// WHICH ADDRESS (Fix 2, 27 Sep 2026). Only the tunnel's own address counts:
// the one cloudflared prints inside its banner box ("|  https://<words>.trycloudflare.com  |")
// when it is handed a tunnel. Never https://api.trycloudflare.com (cloudflared's
// own service, in its "failed to request quick Tunnel" line) and never an address
// out of an error line (ERR "Request failed ... dest=https://<old>.trycloudflare.com/...").
// The latest good address wins.
//
// Run by hand:  ~/.local/bin/node ~/ethan/critique-clone/app/ops/announce-tunnel.mjs [--force]
// ops/heal-tunnel.mjs imports runOnce() to tell both databases at once after it restarts the tunnel.
import { readFileSync, writeFileSync, existsSync, openSync, readSync, fstatSync, closeSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOME = homedir();
export const TUNNEL_LOG = join(HOME, 'ethan/critique-clone/app/log/tunnel.log');
const LOG_DIR = join(HOME, 'ethan/critique-clone/app/log');
const SECRETS = join(HOME, 'ethan/secrets');
const DATABASES = [
  {
    name: 'confidence',
    account: '369bac6cfd5d0c04f2f36548687986d8',
    tokenFile: join(SECRETS, 'cloudflare-api-token'),
    id: 'ed3bfadb-4c02-47ef-ba3e-74dc221510a4',
    told: join(LOG_DIR, 'ADDRESS.txt'),
  },
  {
    name: 'confidence-test',
    account: '2b7c420593f22b06066c0c16be449f9e',
    tokenFile: join(SECRETS, 'cloudflare-api-token-test'),
    id: 'e3e81f6c-242c-4767-8888-d64338b3cb1e',
    told: join(LOG_DIR, 'ADDRESS-test.txt'),
  },
];

function say(obj) {
  console.log(JSON.stringify({ at: new Date().toISOString(), ...obj }));
}

// The address line of cloudflared's banner: "<time> INF |  https://<words>.trycloudflare.com   |".
// Anchored on the box's two bars, so an address inside any other line (an error's
// dest=..., a failed request to api.trycloudflare.com) never matches.
const BANNER_ADDRESS = /\|\s+(https:\/\/[a-z0-9-]+\.trycloudflare\.com)\/?\s+\|\s*$/i;
const NOT_A_TUNNEL = /^https:\/\/api\.trycloudflare\.com$/i;
const LEVEL = /\s(ERR|WRN|WARN|ERROR|FTL|FATAL)\s/;

/** The newest tunnel address in cloudflared's log text, or null. Pure, for the tests. */
export function newestAddress(text) {
  let found = null;
  for (const line of String(text ?? '').split('\n')) {
    if (LEVEL.test(line)) continue;
    const m = BANNER_ADDRESS.exec(line);
    if (!m) continue;
    const address = m[1].toLowerCase();
    if (NOT_A_TUNNEL.test(address)) continue;
    found = address;
  }
  return found;
}

/** The last `bytes` of a file as text ('' when it is missing). */
export function tail(file, bytes = 4 * 1024 * 1024) {
  if (!existsSync(file)) return '';
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const len = Math.min(size, bytes);
    const buf = Buffer.alloc(len);
    readSync(fd, buf, 0, len, size - len);
    return buf.toString('utf8');
  } finally {
    closeSync(fd);
  }
}

/** The tunnel's current public address, from its own log, or null. */
export function currentAddress(file = TUNNEL_LOG) {
  return newestAddress(tail(file));
}

async function d1(db, sql, params) {
  const token = readFileSync(db.tokenFile, 'utf8').trim();
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${db.account}/d1/database/${db.id}/query`,
    {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ sql, params }),
      signal: AbortSignal.timeout(20000),
    },
  );
  const body = await res.json();
  if (!res.ok || !body.success) {
    throw new Error(`d1 refused: ${res.status} ${JSON.stringify(body.errors || body).slice(0, 200)}`);
  }
  return body;
}

/**
 * One announce: tell each database the current address when it differs from what
 * it was last told. Returns one { db, did } per database ('announced', 'unchanged',
 * 'failed'), or [] when the log holds no address yet. Never throws; never logs a token.
 */
export async function runOnce({ force = false, log = say } = {}) {
  const address = currentAddress();
  if (!address) {
    log({ msg: 'no address in the tunnel log yet' });
    return [];
  }
  const out = [];
  for (const db of DATABASES) {
    const told = existsSync(db.told) ? readFileSync(db.told, 'utf8').trim() : '';
    if (told === address && !force) {
      log({ msg: 'unchanged', db: db.name, address });
      out.push({ db: db.name, did: 'unchanged', address });
      continue;
    }
    try {
      await d1(
        db,
        `INSERT INTO settings (key, value, updated_at) VALUES ('llm_base_url', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        [address, new Date().toISOString()],
      );
      writeFileSync(db.told, address + '\n');
      log({ msg: 'announced', db: db.name, address });
      out.push({ db: db.name, did: 'announced', address });
    } catch (err) {
      log({ msg: 'announce failed, will try again next minute', db: db.name, error: String(err.message || err) });
      out.push({ db: db.name, did: 'failed', address });
    }
  }
  return out;
}

// Run as a program (the announce timer), never when imported.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await runOnce({ force: process.argv.includes('--force') });
}
