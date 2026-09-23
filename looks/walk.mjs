// Fresh-user walk: for each width, list what's visible first, every link/button and whether it leads anywhere.
import { spawn } from 'node:child_process';
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1243/chrome-linux-arm64/chrome';
const url = process.argv[2], port = 9900 + Math.floor(Math.random() * 90);
const ch = spawn(CHROME, ['--headless=new', '--no-sandbox', `--remote-debugging-port=${port}`, '--user-data-dir=/tmp/claude-1000/-home-pmarnad-ethan/1f190b50-10b9-4ac5-9508-66ffb6da08f7/scratchpad/walkprof-'+Date.now(), 'about:blank'], { stdio: 'ignore' });
let l; for (let i = 0; i < 50 && !l; i++) { await new Promise(r => setTimeout(r, 200)); try { l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch {} }
const ws = new WebSocket(l.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { pend.get(m.id)?.(m); } };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
for (const w of [390, 1440]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: w < 800 ? 844 : 900, deviceScaleFactor: 1, mobile: w < 800 });
  await send('Page.navigate', { url }); await new Promise(r => setTimeout(r, 1500));
  const r = await send('Runtime.evaluate', { returnByValue: true, expression: `(()=>{
    const H=innerHeight, vis=e=>{const b=e.getBoundingClientRect();return b.width>0&&b.height>0&&getComputedStyle(e).visibility!=='hidden'};
    const first=[...document.querySelectorAll('h1,h2,p,a,button,nav')].filter(e=>vis(e)&&e.getBoundingClientRect().top<H).map(e=>e.tagName+': '+e.innerText.replace(/\\s+/g,' ').slice(0,70));
    const acts=[...document.querySelectorAll('a,button,[data-m],[data-p]')].filter(vis).map(e=>{const h=e.getAttribute('href');let to='(button, '+(e.onclick||e.dataset.m||e.dataset.p?'has handler?':'no handler')+')';
      if(h!==null){to=h==='#'?'DEAD LINK (#)':h.startsWith('#')?(document.querySelector(h)?'jumps to '+h:'MISSING TARGET '+h):'goes to '+h}
      return '  ['+e.innerText.replace(/\\s+/g,' ').trim().slice(0,32)+'] '+to});
    const heads=[...document.querySelectorAll('h1,h2')].map(e=>e.innerText.replace(/\\s+/g,' '));
    const sticky=getComputedStyle(document.querySelector('header')).position;
    return {first,acts,heads,sticky,pageH:document.documentElement.scrollHeight}})()` });
  const v = r.result.result.value;
  console.log(`\n=== ${w}px: page is ${v.pageH}px tall (${(v.pageH / (w < 800 ? 844 : 900)).toFixed(1)} screens), header ${v.sticky}`);
  console.log('First screen:\n  ' + v.first.join('\n  '));
  console.log('Headings in order: ' + v.heads.join(' | '));
  console.log('Everything clickable:\n' + v.acts.join('\n'));
}
ws.close(); ch.kill();
