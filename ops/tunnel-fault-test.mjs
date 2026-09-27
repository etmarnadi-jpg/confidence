// The proof that the tunnel heals itself (ops/heal-tunnel.mjs), against the real Workers.
//
// THE FAULT. cloudflared (confidence-tunnel's MainPID, by its exact PID, never a
// pkill) is paused with SIGSTOP for FAULT_S seconds and then let go with SIGCONT.
// It stays alive the whole time, so systemd sees nothing wrong and Restart=always
// never fires: exactly the 26 Sep 18:10-19:40 "Tunnel not found" case, where the
// process lived on and the address was dead. A new cloudflared started inside the
// window (by the heal) is paused too, by its own exact PID, so the fault lasts the
// whole window the way a network outage would. Everything paused is let go at the
// end, on Ctrl-C and on any exit.
//
// THE WATCH. GET /api/health on the TEST Worker (and the live one, read only) every
// PROBE_S seconds, from before the fault until the test Worker says both models
// online again after it. Passes when that happens within 6 minutes of the fault
// ending with nobody touching anything, and the heal log has a RESTARTED line.
// Each probe is a D1 read on each Worker, no write.
//
// Run once (it blips the live site for the fault window), memory-capped:
//   systemd-run --user --scope -p MemoryMax=512M ~/.local/bin/node ops/tunnel-fault-test.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, appendFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = dirname(dirname(fileURLToPath(import.meta.url)));
const TEST = 'https://confidence-test.ethannikhil661.workers.dev';
const LIVE = 'https://confidence.etmarnadi.workers.dev';
const FAULT_S = Number(process.env.FAULT_S || 240);
const PROBE_S = Number(process.env.PROBE_S || 15);
const LIMIT_AFTER_S = 6 * 60;
const OUT = join(APP, 'log', `tunnel-fault-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`);
mkdirSync(dirname(OUT), { recursive: true });

const t0 = Date.now();
function note(line) {
  const l = `${new Date().toISOString()} +${((Date.now() - t0) / 1000).toFixed(1)}s ${line}`;
  appendFileSync(OUT, `${l}\n`);
  process.stdout.write(`${l}\n`);
}

const unit = (prop) => execFileSync('systemctl', ['--user', 'show', 'confidence-tunnel.service', '-p', prop, '--value'], { encoding: 'utf8' }).trim();
const stateOf = (pid) => { try { return readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1][0]; } catch { return null; } };
const commOf = (pid) => { try { return readFileSync(`/proc/${pid}/comm`, 'utf8').trim(); } catch { return null; } };

const paused = new Set();
function letGo() {
  for (const pid of paused) {
    try { process.kill(pid, 'SIGCONT'); } catch { /* already gone */ }
  }
}
process.on('exit', letGo);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { letGo(); process.exit(130); });

async function health(base) {
  const began = Date.now();
  try {
    const res = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(20000) });
    const body = await res.json().catch(() => ({}));
    const both = res.status === 200 && body.text_model === 'online' && body.vision_model === 'online';
    return { both, line: `${res.status} text ${body.text_model ?? '?'} vision ${body.vision_model ?? '?'}`, ms: Date.now() - began };
  } catch (err) {
    return { both: false, line: `no answer (${String(err?.message || err).slice(0, 60)})`, ms: Date.now() - began };
  }
}

const healLog = join(APP, 'log', 'heal.log');
const healStart = existsSync(healLog) ? readFileSync(healLog, 'utf8').length : 0;
const restartsBefore = unit('NRestarts');
const pidBefore = Number(unit('MainPID'));

note(`fault ${FAULT_S} s; health every ${PROBE_S} s; tunnel pid ${pidBefore} (${commOf(pidBefore)}), systemd restarts so far ${restartsBefore}`);

const beforeT = await health(TEST);
const beforeL = await health(LIVE);
note(`before: test ${beforeT.line}; live ${beforeL.line}`);
if (!beforeT.both) { note('FAIL: the test Worker did not say both models online before the fault'); process.exit(1); }

// The fault.
const faultStart = Date.now();
const faultEnd = faultStart + FAULT_S * 1000;
note('FAULT STARTS: pausing cloudflared (and any new one) until the window ends');
let nextProbe = Date.now();
let firstOffline = null;
while (Date.now() < faultEnd) {
  const pid = Number(unit('MainPID'));
  if (pid > 0 && commOf(pid) === 'cloudflared' && stateOf(pid) && stateOf(pid) !== 'T') {
    try { process.kill(pid, 'SIGSTOP'); paused.add(pid); note(`paused cloudflared pid ${pid} (unit ${unit('ActiveState')})`); } catch (err) { note(`could not pause ${pid}: ${err.message}`); }
  }
  if (Date.now() >= nextProbe) {
    nextProbe = Date.now() + PROBE_S * 1000;
    const [t, l] = await Promise.all([health(TEST), health(LIVE)]);
    if (!t.both && !firstOffline) firstOffline = Date.now();
    note(`during: test ${t.line}; live ${l.line}; tunnel pid ${unit('MainPID')} ${unit('ActiveState')}`);
  }
  await new Promise((r) => setTimeout(r, 1000));
}
letGo();
note(`FAULT ENDS: SIGCONT to ${[...paused].join(', ') || 'nothing'}; tunnel pid now ${unit('MainPID')}`);
paused.clear();

// After: wait, touching nothing, until the test Worker says both models online.
let testOk = null;
let liveOk = null;
while (Date.now() - faultEnd < (LIMIT_AFTER_S + 120) * 1000 && !(testOk && liveOk)) {
  const [t, l] = await Promise.all([health(TEST), health(LIVE)]);
  if (t.both && !testOk) testOk = Date.now();
  if (l.both && !liveOk) liveOk = Date.now();
  note(`after: test ${t.line}; live ${l.line}`);
  if (testOk && liveOk) break;
  await new Promise((res) => setTimeout(res, PROBE_S * 1000));
}

const heal = existsSync(healLog) ? readFileSync(healLog, 'utf8').slice(healStart).trim() : '';
note(`heal.log during the test:\n${heal || '(nothing)'}`);
const restartsAfter = unit('NRestarts');
note(`systemd's own restarts of confidence-tunnel: before ${restartsBefore}, after ${restartsAfter} (a heal restart is a stop+start, not counted there); tunnel pid ${pidBefore} -> ${unit('MainPID')}`);
note(`first offline on the test Worker ${firstOffline ? `${((firstOffline - faultStart) / 1000).toFixed(0)} s into the fault` : 'never seen'}`);
const s = (t) => (t ? `${((t - faultEnd) / 1000).toFixed(0)} s after the fault ended` : 'never');
note(`test Worker both models online again: ${s(testOk)}; live Worker: ${s(liveOk)}`);
const restarted = /RESTARTED confidence-tunnel/.test(heal);
const ok = restarted && testOk && (testOk - faultEnd) / 1000 <= LIMIT_AFTER_S;
note(`${ok ? 'PASS' : 'FAIL'}: ${restarted ? 'the heal restarted the tunnel' : 'no RESTARTED line'}; test Worker healthy ${s(testOk)} (limit ${LIMIT_AFTER_S} s)`);
process.exit(ok ? 0 : 1);
