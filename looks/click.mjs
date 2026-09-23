// Clicks through look 5 like a user (real mouse events at element centres) and reports what happened.
import { spawn } from 'node:child_process';
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1243/chrome-linux-arm64/chrome';
const url = process.argv[2], port = 9800 + Math.floor(Math.random() * 90);
const ch = spawn(CHROME, ['--headless=new', '--no-sandbox', `--remote-debugging-port=${port}`, '--user-data-dir=/tmp/claude-1000/-home-pmarnad-ethan/1f190b50-10b9-4ac5-9508-66ffb6da08f7/scratchpad/clickprof', 'about:blank'], { stdio: 'ignore' });
let l; for (let i = 0; i < 50 && !l; i++) { await new Promise(r => setTimeout(r, 200)); try { l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch {} }
const ws = new WebSocket(l.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) pend.get(m.id)?.(m); };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async x => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result.result.value;
const wait = ms => new Promise(r => setTimeout(r, ms));
async function click(sel) {
  await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:'center',behavior:'instant'})`); await wait(250);
  const b = await ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  const top = await ev(`(()=>{const e=document.elementFromPoint(${b.x},${b.y});return e&&(e.closest(${JSON.stringify(sel)})?'ok':'covered by '+e.tagName+'.'+e.className)})()`);
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: b.x, y: b.y, button: 'left', clickCount: 1 });
  await wait(900); return top;
}
const say = (step, ok, detail) => console.log(`${ok ? 'PASS' : 'FAIL'}  ${step}${detail ? '  (' + detail + ')' : ''}`);
for (const w of [390, 1440]) {
  console.log(`\n=== ${w}px`);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: w < 800 ? 844 : 900, deviceScaleFactor: 1, mobile: w < 800 });
  await send('Page.navigate', { url }); await wait(1500);
  if (w < 800) {
    let t = await click('#menu'); say('Menu opens the section list', await ev(`getComputedStyle(document.querySelector('#sheet')).display!=='none'`), t);
    t = await click('#sheet a[href="#day"]'); await wait(600);
    say('Menu > A sample day lands on that section, header still visible', await ev(`(()=>{const r=document.querySelector('#day').getBoundingClientRect();return Math.abs(r.top-64)<30&&document.querySelector('header').getBoundingClientRect().top===0})()`), t);
    say('Menu closes after choosing', await ev(`getComputedStyle(document.querySelector('#sheet')).display==='none'`));
  } else {
    let t = await click('nav.top a[href="#breathe"]'); await wait(900);
    say('Top menu > Breathing lands on that section', await ev(`Math.abs(document.querySelector('#breathe').getBoundingClientRect().top-64)<30`), t);
    say('Current section lights up in the menu', await ev(`document.querySelector('nav.top a.on')?.textContent==='Breathing'`), await ev(`document.querySelector('nav.top a.on')?.textContent`));
  }
  let t = await click('[data-m="50"]'); say('Choosing 50 min sets the clock', (await ev(`document.querySelector('#clock').textContent`)) === '50:00', t);
  t = await click('#go'); await wait(2200);
  const c = await ev(`document.querySelector('#clock').textContent`); say('Start runs the timer', c < '50:00' && c > '49:50', c + ', ' + t);
  t = await click('#go'); const c1 = await ev(`document.querySelector('#clock').textContent`); await wait(1500);
  say('Pause stops it', c1 === await ev(`document.querySelector('#clock').textContent`), await ev(`document.querySelector('#go').textContent`));
  t = await click('#reset'); say('Reset goes back to 50:00', (await ev(`document.querySelector('#clock').textContent`)) === '50:00', t);
  t = await click('[data-p="box"]'); say('Breathing pattern Box switches', (await ev(`document.querySelector('#pdesc').textContent`)).startsWith('Four'), t);
  t = await click('#tasks .task:nth-of-type(1)'); t = await click('#tasks > div:nth-child(2) .task:nth-of-type(1)');
  say('Ticking two tasks adds up XP', (await ev(`document.querySelector('#xpn').textContent`)) === '45 of 155 XP today', await ev(`document.querySelector('#xpn').textContent`) + ', ' + t);
  t = await click('#quiz'); say('Quiz button answers', (await ev(`document.querySelector('#quiznote').textContent`)).length > 10, t);
  t = await click('.step a[href="#day"]'); await wait(600);
  say('"See a sample day" link lands on it', await ev(`Math.abs(document.querySelector('#day').getBoundingClientRect().top-64)<30`), t);
}
ws.close(); ch.kill();
