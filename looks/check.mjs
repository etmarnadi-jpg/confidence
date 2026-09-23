// Opens each look in headless Chromium at several widths; reports overflow, banned copy, console output; saves screenshots.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1243/chrome-linux-arm64/chrome';
const base = process.argv[2]; const pages = process.argv[3].split(','); const out = process.argv[4];
const widths = [320, 390, 768, 1024, 1440, 2560];
const shots = new Set([390, 1024, 1440]);
fs.mkdirSync(out, { recursive: true });
const port = 9333 + Math.floor(Math.random() * 500);
const ch = spawn(CHROME, ['--headless=new', '--no-sandbox', '--hide-scrollbars', `--remote-debugging-port=${port}`, '--user-data-dir=' + out + '/prof', 'about:blank'], { stdio: 'ignore' });
let ver; for (let i = 0; i < 50 && !ver; i++) { await new Promise(r => setTimeout(r, 200)); try { ver = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch {} }
const ws = new WebSocket(ver.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map(); const logs = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Runtime.consoleAPICalled' || m.method === 'Runtime.exceptionThrown' || (m.method === 'Log.entryAdded')) logs.push(JSON.stringify(m.params).slice(0, 200)); };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
const banned = /\b(unlock|unleash|elevate|empower|supercharge|transform|next level|seamless(ly)?|effortless(ly)?|game-changer|AI-powered|critique|lorem|john doe|get started|test user|built with|made with|powered by|beta|demo)\b|—|!/i;
for (const p of pages) for (const w of widths) {
  logs.length = 0;
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: w < 800 ? 844 : 900, deviceScaleFactor: 1, mobile: w < 800 });
  await send('Page.navigate', { url: base + p });
  await new Promise(r => setTimeout(r, 1500));
  const r = await send('Runtime.evaluate', { returnByValue: true, awaitPromise: true, expression: `(async()=>{await document.fonts.ready;
    const W=document.documentElement.clientWidth, issues=[];
    if(document.documentElement.scrollWidth>W) issues.push('page scrolls sideways: '+document.documentElement.scrollWidth+'>'+W);
    for(const el of document.querySelectorAll('body *')){const b=el.getBoundingClientRect(); if(b.width===0) continue;
      if(b.right>W+0.5||b.left<-0.5) issues.push('outside: '+el.tagName+'.'+el.className+' '+Math.round(b.left)+'..'+Math.round(b.right));
      if(!(el instanceof SVGElement)&&el.scrollWidth>el.clientWidth+1&&getComputedStyle(el).overflowX==='visible'&&el.clientWidth>0&&el.children.length===0) issues.push('text overflows: '+el.tagName+' '+el.textContent.slice(0,30));}
    const txt=document.body.innerText; const m=txt.match(${banned}); if(m) issues.push('banned copy: '+m[0]+' near '+txt.slice(Math.max(0,m.index-30),m.index+30).replace(/\\n/g,' '));
    const bl=[...document.body.children].filter(e=>getComputedStyle(e).position==='static'&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().width<W-1&&e.tagName!=='SCRIPT').map(e=>e.tagName+'.'+e.className+' '+Math.round(e.getBoundingClientRect().width));
    if(bl.length) issues.push('not full width: '+bl.join(', '));
    return {h:document.documentElement.scrollHeight, issues:[...new Set(issues)].slice(0,12)};})()` });
  const v = r.result.result.value;
  console.log(`${p} @${w}: height ${v.h}${v.issues.length ? '\n   ' + v.issues.join('\n   ') : ' OK'}${logs.length ? '\n   console: ' + logs.join(' | ') : ''}`);
  if (shots.has(w)) {
    const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70, captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: Math.min(v.h, 6000), scale: 1 } });
    fs.writeFileSync(`${out}/${p.replace(/\W/g, '')}-${w}.jpg`, Buffer.from(s.result.data, 'base64'));
  }
}
ws.close(); ch.kill();
