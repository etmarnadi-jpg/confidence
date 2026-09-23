// Clicks through look 1 like a user and reports each step.
import { spawn } from 'node:child_process';
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1243/chrome-linux-arm64/chrome';
const url = process.argv[2], port = 9600 + Math.floor(Math.random() * 90);
const ch = spawn(CHROME, ['--headless=new', '--no-sandbox', `--remote-debugging-port=${port}`, '--user-data-dir=/tmp/claude-1000/-home-pmarnad-ethan/1f190b50-10b9-4ac5-9508-66ffb6da08f7/scratchpad/c1-' + Date.now(), 'about:blank'], { stdio: 'ignore' });
let l; for (let i = 0; i < 50 && !l; i++) { await new Promise(r => setTimeout(r, 200)); try { l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch {} }
const ws = new WebSocket(l.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) pend.get(m.id)?.(m); };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async x => (await send('Runtime.evaluate', { expression: x, returnByValue: true })).result.result.value;
const wait = ms => new Promise(r => setTimeout(r, ms));
async function click(sel) { const b = await ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: b.x, y: b.y, button: 'left', clickCount: 1 }); await wait(1000); }
const at = id => ev(`Math.abs(document.querySelector('${id}').getBoundingClientRect().top-68)<30`);
const say = (s, ok) => console.log((ok ? 'PASS  ' : 'FAIL  ') + s);
for (const w of [390, 1440]) {
  console.log('=== ' + w + 'px');
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: w < 800 ? 844 : 900, deviceScaleFactor: 1, mobile: w < 800 });
  await send('Page.navigate', { url }); await wait(1500);
  for (const [sec, name] of [['#today', 'Today'], ['#ranks', 'Ranks']]) {
    if (w < 800) { await click('#menu'); say('Menu opens', await ev(`getComputedStyle(document.querySelector('#sheet')).display!=='none'`)); await click(`#sheet a[href="${sec}"]`); }
    else await click(`nav.top a[href="${sec}"]`);
    say(`${name} lands on its section`, await at(sec));
    if (w >= 800) say(`${name} lights up in the menu`, await ev(`document.querySelector('nav.top a.on')?.getAttribute('href')==='${sec}'`));
    say('Header still on screen', await ev(`document.querySelector('header').getBoundingClientRect().top===0`));
  }
  await click('header .btn.p'); say('Take the quiz brings the start section fully on screen', await ev(`(()=>{const r=document.querySelector('#start').getBoundingClientRect();return r.top>=60&&r.bottom<=innerHeight})()`));
  await click('#quiz'); say('Quiz button answers', (await ev(`document.querySelector('#note').textContent`)).length > 10);
}
ws.close(); ch.kill();
