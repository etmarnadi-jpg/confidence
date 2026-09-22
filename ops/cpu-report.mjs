// CPU per route from a `wrangler tail --format json` capture.
//   wrangler tail --env test --format json > log/tail.jsonl   (during a suite run)
//   node ops/cpu-report.mjs log/tail.jsonl [min_ms]
// Prints each route (ids folded to :id) with count, p50 and max cpuTime, worst first.
import { readFileSync } from "node:fs";

const file = process.argv[2];
const min = Number(process.argv[3] ?? 0);
const text = readFileSync(file, "utf8");
// wrangler prints pretty JSON objects back to back; split on top-level braces.
const events = [];
let depth = 0, start = -1, inStr = false;
for (let i = 0; i < text.length; i++) {
  const ch = text[i];
  if (inStr) { if (ch === "\\") i++; else if (ch === '"') inStr = false; continue; }
  if (ch === '"') inStr = true;
  else if (ch === "{") { if (depth++ === 0) start = i; }
  else if (ch === "}" && --depth === 0) { try { events.push(JSON.parse(text.slice(start, i + 1))); } catch {} }
}
const rows = new Map();
const outcomes = {};
for (const e of events) {
  outcomes[e.outcome] = (outcomes[e.outcome] ?? 0) + 1;
  const req = e.event?.request;
  const key = req ? `${req.method} ${new URL(req.url).pathname.replace(/\/[0-9A-HJKMNP-TV-Z]{26}(?=\/|$)/g, "/:id").replace(/\/push-sink\/[^/]+/, "/push-sink/:id")}` : `cron ${e.event?.cron ?? "?"}`;
  const r = rows.get(key) ?? [];
  r.push(e.cpuTime ?? 0);
  rows.set(key, r);
}
const out = [...rows].map(([k, v]) => { v.sort((a, b) => a - b); return { route: k, n: v.length, p50: v[Math.floor(v.length / 2)], max: v[v.length - 1] }; }).sort((a, b) => b.max - a.max);
console.log(`${events.length} events, outcomes ${JSON.stringify(outcomes)}`);
const all = [...rows.values()].flat().sort((a, b) => a - b);
console.log(`all requests: p50 ${all[Math.floor(all.length / 2)]} ms, mean ${(all.reduce((s, x) => s + x, 0) / all.length).toFixed(1)} ms, over 10 ms: ${all.filter((x) => x > 10).length}`);
for (const r of out.filter((r) => r.max >= min)) console.log(`${String(r.max).padStart(4)} max ${String(r.p50).padStart(4)} p50 ${String(r.n).padStart(4)}×  ${r.route}`);
