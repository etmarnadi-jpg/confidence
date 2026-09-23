// Screenshots a page one viewport at a time (what a person actually sees), at 2x for detail.
import { spawn } from 'node:child_process'; import fs from 'node:fs';
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1243/chrome-linux-arm64/chrome';
const [url, w, h, out] = [process.argv[2], +process.argv[3], +process.argv[4], process.argv[5]];
fs.mkdirSync(out, { recursive: true }); const port = 9700 + Math.floor(Math.random() * 90);
const ch = spawn(CHROME, ['--headless=new', '--no-sandbox', '--hide-scrollbars', `--remote-debugging-port=${port}`, '--user-data-dir=' + out + '/p', 'about:blank'], { stdio: 'ignore' });
let l; for (let i = 0; i < 50 && !l; i++) { await new Promise(r => setTimeout(r, 200)); try { l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch {} }
const ws = new WebSocket(l.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) pend.get(m.id)?.(m); };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: w < 800 ? 2 : 1, mobile: w < 800 });
await send('Page.navigate', { url }); await new Promise(r => setTimeout(r, 2000));
const H = (await send('Runtime.evaluate', { expression: 'document.documentElement.scrollHeight', returnByValue: true })).result.result.value;
let n = 0; for (let y = 0; y < H; y += h - 60) {
  await send('Runtime.evaluate', { expression: `scrollTo(0,${y})` }); await new Promise(r => setTimeout(r, 500));
  const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
  fs.writeFileSync(`${out}/s${String(++n).padStart(2, '0')}.jpg`, Buffer.from(s.result.data, 'base64'));
}
console.log(n, 'screens'); ws.close(); ch.kill();
