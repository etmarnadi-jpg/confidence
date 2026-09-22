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
//
// WHAT IT NEVER DOES. It never prints the Cloudflare token; the token is read
// off disk at the moment of the call and never put in the environment or the
// log. A failed write is logged and the run ends cleanly, so the next minute
// tries again.
//
// Run by hand:  ~/.local/bin/node ~/ethan/critique-clone/app/ops/announce-tunnel.mjs [--force]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const HOME = homedir();
const TUNNEL_LOG = join(HOME, 'ethan/critique-clone/app/log/tunnel.log');
const LOG_DIR = join(HOME, 'ethan/critique-clone/app/log');
const TOKEN_FILE = join(HOME, 'ethan/secrets/cloudflare-api-token');
const ACCOUNT_ID = '369bac6cfd5d0c04f2f36548687986d8';
const DATABASES = [
  { name: 'confidence', id: 'ed3bfadb-4c02-47ef-ba3e-74dc221510a4', told: join(LOG_DIR, 'ADDRESS.txt') },
  { name: 'confidence-test', id: 'fc52a0c0-d30f-49e7-8b37-88daad7ae8df', told: join(LOG_DIR, 'ADDRESS-test.txt') },
];
const FORCE = process.argv.includes('--force');

function say(obj) {
  console.log(JSON.stringify({ at: new Date().toISOString(), ...obj }));
}

function newestAddress() {
  if (!existsSync(TUNNEL_LOG)) return null;
  const text = readFileSync(TUNNEL_LOG, 'utf8');
  const hits = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/g);
  return hits && hits.length ? hits[hits.length - 1] : null;
}

async function d1(databaseId, sql, params) {
  const token = readFileSync(TOKEN_FILE, 'utf8').trim();
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/d1/database/${databaseId}/query`,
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

const address = newestAddress();
if (!address) {
  say({ msg: 'no address in the tunnel log yet' });
  process.exit(0);
}

for (const db of DATABASES) {
  const told = existsSync(db.told) ? readFileSync(db.told, 'utf8').trim() : '';
  if (told === address && !FORCE) {
    say({ msg: 'unchanged', db: db.name, address });
    continue;
  }
  try {
    await d1(
      db.id,
      `INSERT INTO settings (key, value, updated_at) VALUES ('llm_base_url', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [address, new Date().toISOString()],
    );
    writeFileSync(db.told, address + '\n');
    say({ msg: 'announced', db: db.name, address });
  } catch (err) {
    say({ msg: 'announce failed, will try again next minute', db: db.name, error: String(err.message || err) });
  }
}
