// The tunnel heals itself (Fix 2, 27 Sep 2026).
//
// WHY THIS EXISTS. From 18:10 to 19:40 UTC on 26 Sep 2026 the live site had both
// models offline. Cloudflare had dropped the quick tunnel on its side;
// cloudflared stayed alive printing "Register tunnel error ... Unauthorized:
// Tunnel not found", so the unit's Restart=always never fired and the announce
// timer kept saying "unchanged". It took a manual
// `systemctl --user restart confidence-tunnel`. A live process is not a working
// tunnel, so this checks the thing that matters: the public address, end to end.
// (Same pattern as the receptionist's door/heal.mjs, robot-demo commit 2e3009f.)
//
// WHAT IT DOES, once a minute (ops/units/confidence-tunnel-heal.timer):
//   1. Reads the tunnel's current public address out of its own log
//      (ops/announce-tunnel.mjs currentAddress(): the banner address only).
//   2. Asks <address>/text/v1/models and <address>/vision/v1/models, exactly the
//      way the Worker's /api/health does (Bearer key, a model list back). If
//      either answers with a model list, the tunnel works.
//   3. If neither does, asks the gateway itself on 127.0.0.1:8084 the same two
//      paths. If the gateway (or both models behind it) does not answer here,
//      the tunnel is not to blame and the failure is not counted: a new tunnel
//      would not help.
//   4. After 3 counted failures in a row, restarts confidence-tunnel (only that
//      unit), waits for the new address in the log and runs the announce once, so
//      both databases hear it without waiting for the announce timer.
//   5. Never more than one restart every 5 minutes. One RESTARTED line per restart
//      in log/heal.log, one short line per failed check, and an "ok" line on the
//      first check, when it recovers and once an hour (so the log stays small).
//
// WHAT IT NEVER DOES. It never prints, logs or puts in the environment the model
// key (read off disk, secrets/llm-api-key, at the moment of the call) or a
// Cloudflare token (the announce reads its own). It never touches any unit but
// confidence-tunnel. It always exits 0: a failure is in the log, and the next
// minute tries again.
//
// Turn it off:  systemctl --user disable --now confidence-tunnel-heal.timer
// Run by hand:  ~/.local/bin/node ~/ethan/critique-clone/app/ops/heal-tunnel.mjs
import { readFileSync, writeFileSync, renameSync, appendFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { currentAddress, runOnce as announceOnce } from './announce-tunnel.mjs';

const HOME = homedir();
const LOG_DIR = join(HOME, 'ethan/critique-clone/app/log');
const HEAL_LOG = join(LOG_DIR, 'heal.log');
const ANNOUNCE_LOG = join(LOG_DIR, 'announce.log');
const STATE_FILE = join(LOG_DIR, '.heal.json');
const KEY_FILE = join(HOME, 'ethan/secrets/llm-api-key');
const UNIT = 'confidence-tunnel.service';
export const GATEWAY = 'http://127.0.0.1:8084';
const KINDS = ['text', 'vision'];

export const FAILS_BEFORE_RESTART = 3;
export const MIN_GAP_MS = 5 * 60 * 1000;          // never two restarts inside 5 minutes
export const CHECK_TIMEOUT_MS = 8000;             // the Worker allows 3 s; slack here, so a slow minute is not a miss
export const NEW_ADDRESS_WAIT_MS = 90 * 1000;
export const OK_LINE_EVERY_MS = 60 * 60 * 1000;   // an "ok" line at most once an hour

export function say(line, file = HEAL_LOG) {
  try {
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, `${new Date().toISOString()} ${line}\n`);
  } catch { /* a log that cannot be written must not stop the check */ }
}

/** The model key, or null. Read at the moment of the call; never logged. */
function readKey(file = KEY_FILE) {
  try { return readFileSync(file, 'utf8').trim() || null; } catch { return null; }
}

/** The saved count of failed checks, the last restart and the last "ok" line. Never throws. */
export function readState(file = STATE_FILE) {
  try {
    const held = JSON.parse(readFileSync(file, 'utf8'));
    return {
      fails: Number(held.fails) || 0,
      lastRestart: Number(held.lastRestart) || 0,
      lastOkLine: Number(held.lastOkLine) || 0,
    };
  } catch {
    return { fails: 0, lastRestart: 0, lastOkLine: 0 };
  }
}

export function writeState(state, file = STATE_FILE) {
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(state)}\n`, { mode: 0o644 });
  renameSync(tmp, file);
}

/**
 * GET <base>/<kind>/v1/models the way the Worker's pingModel does. Returns
 * { ok, why }: ok only for a 200 with a non-empty model list. `why` never holds a key.
 */
export async function modelsAnswer(base, kind, key, { fetchFn = fetch, timeoutMs = CHECK_TIMEOUT_MS } = {}) {
  let res;
  try {
    res = await fetchFn(`${base}/${kind}/v1/models`, {
      headers: key ? { authorization: `Bearer ${key}` } : {},
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const why = err?.name === 'TimeoutError' ? 'timed out' : err?.cause?.code || err?.message || String(err);
    return { ok: false, why: `${kind}: no answer (${String(why).slice(0, 60)})` };
  }
  let body = null;
  try { body = await res.json(); } catch { /* not json: a Cloudflare error page */ }
  if (res.status !== 200) return { ok: false, why: `${kind}: status ${res.status}` };
  const list = body && Array.isArray(body.data) && body.data.length > 0;
  return list ? { ok: true, why: `${kind}: 200` } : { ok: false, why: `${kind}: 200 but no model list` };
}

/** Both kinds against one base. ok when either answers with a model list. */
export async function baseAnswers(base, key, opts = {}) {
  const results = await Promise.all(KINDS.map((k) => modelsAnswer(base, k, key, opts)));
  return { ok: results.some((r) => r.ok), why: results.map((r) => r.why).join(', ') };
}

/** `systemctl --user restart confidence-tunnel.service`, and nothing else. */
export function restartTunnel() {
  return new Promise((resolve) => {
    execFile('systemctl', ['--user', 'restart', UNIT], { timeout: 90000 }, (err, _out, errText) => {
      resolve(err ? { ok: false, detail: String(errText || err.message).trim().slice(0, 160) } : { ok: true });
    });
  });
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Wait for an address in the tunnel log that is not `old`. */
export async function waitForNewAddress(old, { read = () => currentAddress(), waitMs = NEW_ADDRESS_WAIT_MS, stepMs = 2000 } = {}) {
  const until = Date.now() + waitMs;
  for (;;) {
    const now = read();
    if (now && now !== old) return now;
    if (Date.now() >= until) return null;
    await pause(stepMs);
  }
}

/** The announce, its JSON lines going to announce.log as the timer's do. */
function announceToItsLog() {
  return announceOnce({
    log: (obj) => {
      try { appendFileSync(ANNOUNCE_LOG, `${JSON.stringify({ at: new Date().toISOString(), by: 'heal', ...obj })}\n`); } catch { /* ignore */ }
    },
  });
}

/**
 * One check. Returns a small record of what it did; never throws on a network fault.
 * Every outside thing is passed in, so the unit test runs it with no network and no systemctl.
 */
export async function checkOnce({
  now = Date.now(),
  address = currentAddress(),
  stateFile = STATE_FILE,
  key = readKey(),
  fetchFn = fetch,
  restart = restartTunnel,
  waitNew = (old) => waitForNewAddress(old),
  announce = announceToItsLog,
  log = say,
} = {}) {
  const state = readState(stateFile);
  const remote = address ? await baseAnswers(address, key, { fetchFn }) : { ok: false, why: 'no address in the tunnel log' };

  if (remote.ok) {
    if (state.fails > 0) {
      log(`ok: the tunnel answers again (${address}) after ${state.fails} failed check${state.fails === 1 ? '' : 's'}`);
      writeState({ ...state, fails: 0, lastOkLine: now }, stateFile);
    } else if (now - state.lastOkLine >= OK_LINE_EVERY_MS) {
      log(`ok: ${address} (${remote.why})`);
      writeState({ ...state, lastOkLine: now }, stateFile);
    }
    return { did: 'nothing', ok: true, address };
  }

  const local = await baseAnswers(GATEWAY, key, { fetchFn });
  if (!local.ok) {
    log(`check failed (${remote.why}) but the gateway on ${GATEWAY} does not answer either (${local.why}); not the tunnel, not counted`);
    return { did: 'nothing', ok: false, why: 'gateway down', address };
  }

  const fails = state.fails + 1;
  log(`check failed (${fails} in a row): ${address || 'no address'}: ${remote.why}; the gateway answers here`);
  if (fails < FAILS_BEFORE_RESTART) {
    writeState({ ...state, fails }, stateFile);
    return { did: 'counted', fails, address };
  }

  const since = now - state.lastRestart;
  if (state.lastRestart && since < MIN_GAP_MS) {
    writeState({ ...state, fails }, stateFile);
    log(`not restarting yet: the last restart was ${Math.round(since / 1000)} s ago (at most one every ${MIN_GAP_MS / 60000} minutes)`);
    return { did: 'waited', fails, address };
  }

  // Written BEFORE the restart, so a run that dies half way can never restart
  // the tunnel again inside five minutes.
  writeState({ ...state, fails: 0, lastRestart: now }, stateFile);
  const began = Date.now();
  const out = await restart();
  if (!out.ok) {
    log(`RESTART of confidence-tunnel FAILED after ${fails} failed checks in a row (${remote.why}): ${out.detail}`);
    return { did: 'restart-failed', fails, address };
  }
  const fresh = await waitNew(address);
  const secs = () => Math.round((Date.now() - began) / 1000);
  if (!fresh) {
    log(`RESTARTED confidence-tunnel after ${fails} failed checks in a row (${remote.why}); no new address after ${secs()} s, the announce timer will send it when it comes`);
    return { did: 'restarted', fails, address, fresh: null };
  }
  let told;
  try { told = await announce(); } catch (err) { told = [{ db: '?', did: `failed (${String(err?.message || err).slice(0, 60)})` }]; }
  const heard = Array.isArray(told) && told.length ? told.map((t) => `${t.db} ${t.did}`).join(', ') : 'nothing announced';
  log(`RESTARTED confidence-tunnel after ${fails} failed checks in a row (${remote.why}); new address ${fresh} in ${secs()} s; ${heard}`);
  return { did: 'restarted', fails, address, fresh, told };
}

// Run as a program (the timer), never when imported by a test.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const out = await checkOnce();
    if (process.stdout.isTTY) process.stdout.write(`${out.did}${out.fresh ? ` ${out.fresh}` : out.address ? ` ${out.address}` : ''}\n`);
  } catch (err) {
    say(`unexpected fault in the tunnel check: ${String(err?.message || err).slice(0, 200)}`);
  }
  process.exit(0);
}
