// Fix 2, 27 Sep 2026: the tunnel heals itself (ops/heal-tunnel.mjs) and the announce
// takes only the tunnel's own address (ops/announce-tunnel.mjs newestAddress).
// No network, no systemctl, no key: everything outside is faked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-ignore plain .mjs ops scripts
import { newestAddress } from "../../ops/announce-tunnel.mjs";
// @ts-ignore plain .mjs ops scripts
import { checkOnce, modelsAnswer, readState, GATEWAY } from "../../ops/heal-tunnel.mjs";

const KEY = "test-model-key-not-a-real-one-0000";
const A1 = "https://first-tunnel-words-here.trycloudflare.com";
const A2 = "https://second-tunnel-words-here.trycloudflare.com";
const banner = (a: string) => `2026-09-26T19:39:54Z INF |  ${a}                                 |`;

// ------------------------------------------------------------ the address reader

test("the address reader takes the banner address", () => {
  const log = [
    "2026-09-26T19:39:50Z INF Requesting new quick Tunnel on trycloudflare.com...",
    "2026-09-26T19:39:54Z INF +--------------------------------------------------------------------------------------------+",
    "2026-09-26T19:39:54Z INF |  Your quick Tunnel has been created! Visit it at (it may take some seconds to be reachable):  |",
    banner(A1),
    "2026-09-26T19:39:54Z INF +--------------------------------------------------------------------------------------------+",
  ].join("\n");
  assert.equal(newestAddress(log), A1);
});

test("the address reader never takes api.trycloudflare.com", () => {
  const log = [
    banner(A1),
    '2026-09-26T19:40:00Z ERR failed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel": context deadline exceeded',
    "2026-09-26T19:40:01Z INF |  https://api.trycloudflare.com  |",
  ].join("\n");
  assert.equal(newestAddress(log), A1);
  assert.equal(newestAddress('Post "https://api.trycloudflare.com/tunnel"'), null);
});

test("the address reader never takes an address out of an error line", () => {
  const log = [
    banner(A1),
    `2026-09-26T05:56:18Z ERR Request failed error="Incoming request ended abruptly: context canceled" connIndex=0 dest=${A2}/text/v1/chat/completions event=0 type=http`,
    `2026-09-26T05:56:19Z ERR |  ${A2}  |`,
    '2026-09-26T18:12:00Z ERR Register tunnel error from server side error="Unauthorized: Tunnel not found" connIndex=0 event=0 ip=198.41.192.27',
  ].join("\n");
  assert.equal(newestAddress(log), A1);
});

test("the latest good address wins; an empty or address-less log gives null", () => {
  assert.equal(newestAddress([banner(A1), "INF some line", banner(A2)].join("\n")), A2);
  assert.equal(newestAddress([banner(A2), banner(A1)].join("\n")), A1);
  assert.equal(newestAddress(""), null);
  assert.equal(newestAddress(null), null);
  assert.equal(newestAddress("INF Requesting new quick Tunnel on trycloudflare.com..."), null);
});

// ------------------------------------------------------------ the heal

type How = "ok" | "down" | "cf530" | "cf404" | "401" | "empty";

/** A fake fetch: the public address answers per `remote()`, the gateway per `local()`. */
function fakeFetch({ remote, local = () => "ok" as How }: { remote: () => How; local?: () => How }) {
  const seen: { url: string; auth: string | undefined }[] = [];
  const fn = async (url: string, opts: { headers?: Record<string, string> } = {}) => {
    seen.push({ url, auth: opts.headers?.authorization });
    const how = url.startsWith(GATEWAY) ? local() : remote();
    if (how === "down") throw new TypeError("fetch failed");
    if (how === "cf530") return new Response("<html>error code: 1033</html>", { status: 530 });
    if (how === "cf404") return new Response("Not Found", { status: 404 });
    if (how === "401") return new Response('{"error":{"code":401}}', { status: 401 });
    if (how === "empty") return new Response('{"data":[]}', { status: 200 });
    return new Response('{"object":"list","data":[{"id":"m"}]}', { status: 200 });
  };
  return { fn, seen };
}

function place() {
  const dir = mkdtempSync(join(tmpdir(), "heal-tunnel-"));
  return { stateFile: join(dir, "state.json") };
}

async function run(p: { stateFile: string }, over: Record<string, unknown> = {}) {
  const lines: string[] = [];
  const calls = { restart: 0, announce: 0 };
  const out = await checkOnce({
    address: A1,
    stateFile: p.stateFile,
    key: KEY,
    restart: async () => { calls.restart += 1; return { ok: true }; },
    waitNew: async (old: string) => (old !== A2 ? A2 : null),
    announce: async () => {
      calls.announce += 1;
      return [{ db: "confidence", did: "announced" }, { db: "confidence-test", did: "announced" }];
    },
    log: (l: string) => lines.push(l),
    ...over,
  });
  return { out, lines, calls };
}

test("the check asks the way the Worker does: /text and /vision /v1/models with the key", async () => {
  const f = fakeFetch({ remote: () => "ok" });
  const r = await modelsAnswer(A1, "text", KEY, { fetchFn: f.fn });
  assert.equal(r.ok, true);
  assert.equal(f.seen[0]!.url, `${A1}/text/v1/models`);
  assert.equal(f.seen[0]!.auth, `Bearer ${KEY}`);
  assert.equal((await modelsAnswer(A1, "vision", KEY, { fetchFn: fakeFetch({ remote: () => "cf530" }).fn })).why, "vision: status 530");
  assert.equal((await modelsAnswer(A1, "text", KEY, { fetchFn: fakeFetch({ remote: () => "empty" }).fn })).ok, false);
  assert.match((await modelsAnswer(A1, "text", KEY, { fetchFn: fakeFetch({ remote: () => "down" }).fn })).why, /no answer/);
});

test("'Tunnel not found' (cloudflared alive, the address dead): three misses in a row restart the tunnel once, and it is announced", async () => {
  const p = place();
  const dead = fakeFetch({ remote: () => "cf530" }).fn;   // Cloudflare's answer for a tunnel it no longer knows
  const t0 = 1_000_000_000_000;
  let r = await run(p, { fetchFn: dead, now: t0 });
  assert.equal(r.out.did, "counted");
  assert.match(r.lines[0]!, /check failed \(1 in a row\).*text: status 530, vision: status 530; the gateway answers here/);
  r = await run(p, { fetchFn: dead, now: t0 + 60e3 });
  assert.equal(r.out.did, "counted");
  assert.equal(r.calls.restart, 0);
  r = await run(p, { fetchFn: dead, now: t0 + 120e3 });
  assert.equal(r.out.did, "restarted");
  assert.equal(r.out.fresh, A2);
  assert.equal(r.calls.restart, 1);
  assert.equal(r.calls.announce, 1);
  const restarted = r.lines.filter((l) => l.startsWith("RESTARTED"));
  assert.equal(restarted.length, 1);
  assert.match(restarted[0]!, /3 failed checks in a row.*second-tunnel-words-here.*confidence announced, confidence-test announced/);
  assert.deepEqual(readState(p.stateFile), { fails: 0, lastRestart: t0 + 120e3, lastOkLine: 0 });
});

test("a paused tunnel (no answer at all) counts the same", async () => {
  const p = place();
  const down = fakeFetch({ remote: () => "down" }).fn;
  const t0 = 2_000_000_000_000;
  for (let i = 0; i < 2; i += 1) assert.equal((await run(p, { fetchFn: down, now: t0 + i * 60e3 })).out.did, "counted");
  assert.equal((await run(p, { fetchFn: down, now: t0 + 120e3 })).out.did, "restarted");
});

test("never two restarts inside five minutes", async () => {
  const p = place();
  const dead = fakeFetch({ remote: () => "cf404" }).fn;
  const t0 = 1_000_000_000_000;
  writeFileSync(p.stateFile, JSON.stringify({ fails: 2, lastRestart: t0 - 4 * 60e3 }));
  let r = await run(p, { fetchFn: dead, now: t0 });
  assert.equal(r.out.did, "waited");
  assert.equal(r.calls.restart, 0);
  assert.match(r.lines.at(-1)!, /not restarting yet/);
  r = await run(p, { fetchFn: dead, now: t0 + 61e3 });            // 5 min 1 s after the last one
  assert.equal(r.out.did, "restarted");
  assert.equal(r.calls.restart, 1);
});

test("a good check clears the count; one model answering is enough", async () => {
  const p = place();
  writeFileSync(p.stateFile, JSON.stringify({ fails: 2, lastRestart: 0 }));
  let n = 0;
  const half = fakeFetch({ remote: () => (n++ % 2 === 0 ? "ok" : "cf530") }).fn;
  const r = await run(p, { fetchFn: half, now: 3e12 });
  assert.equal(r.out.ok, true);
  assert.equal(readState(p.stateFile).fails, 0);
  assert.match(r.lines[0]!, /answers again/);
  assert.equal(r.calls.restart, 0);
});

test("the ok line comes at most once an hour", async () => {
  const p = place();
  const ok = fakeFetch({ remote: () => "ok" }).fn;
  const t0 = 4e12;
  assert.equal((await run(p, { fetchFn: ok, now: t0 })).lines.length, 1);
  assert.equal((await run(p, { fetchFn: ok, now: t0 + 60e3 })).lines.length, 0);
  assert.equal((await run(p, { fetchFn: ok, now: t0 + 3600e3 })).lines.length, 1);
});

test("a gateway that does not answer here is not the tunnel's fault: not counted, not restarted", async () => {
  const p = place();
  writeFileSync(p.stateFile, JSON.stringify({ fails: 2, lastRestart: 0 }));
  for (const local of ["down", "401"] as How[]) {
    const r = await run(p, { fetchFn: fakeFetch({ remote: () => "cf530", local: () => local }).fn });
    assert.equal(r.out.why, "gateway down");
    assert.equal(r.calls.restart, 0);
    assert.equal(readState(p.stateFile).fails, 2);
  }
});

test("no address in the log counts as a failed check while the gateway answers", async () => {
  const p = place();
  const r = await run(p, { address: null, fetchFn: fakeFetch({ remote: () => "ok" }).fn });
  assert.equal(r.out.did, "counted");
  assert.match(r.lines[0]!, /no address in the tunnel log/);
});

test("a failed restart is logged, and no second restart inside five minutes", async () => {
  const p = place();
  const dead = fakeFetch({ remote: () => "cf530" }).fn;
  writeFileSync(p.stateFile, JSON.stringify({ fails: 2, lastRestart: 0 }));
  const r = await run(p, { fetchFn: dead, now: 5e12, restart: async () => ({ ok: false, detail: "Unit not found" }) });
  assert.equal(r.out.did, "restart-failed");
  assert.match(r.lines.at(-1)!, /RESTART of confidence-tunnel FAILED/);
  assert.equal(readState(p.stateFile).lastRestart, 5e12);
});

test("the log never holds the key", async () => {
  const p = place();
  const lines: string[] = [];
  for (let i = 0; i < 4; i += 1) {
    const r = await run(p, { fetchFn: fakeFetch({ remote: () => "down" }).fn, now: 6e12 + i * 60e3 });
    lines.push(...r.lines);
  }
  assert.ok(lines.length >= 4);
  for (const l of lines) assert.ok(!l.includes(KEY));
});
