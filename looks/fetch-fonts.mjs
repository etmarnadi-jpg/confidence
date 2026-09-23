import fs from 'node:fs';
const css = fs.readFileSync('all.css','utf8');
const blocks = [...css.matchAll(/\/\* latin \*\/\s*(@font-face\s*{[^}]*})/g)].map(m=>m[1]);
const seen = new Map(); let out = '';
for (const b of blocks) {
  const fam = b.match(/font-family: '([^']+)'/)[1];
  const url = b.match(/url\((https:[^)]+)\)/)[1];
  if (!seen.has(url)) {
    const name = fam.toLowerCase().replace(/ /g,'-') + '-' + seen.size + '.woff2';
    const r = await fetch(url); fs.writeFileSync(name, Buffer.from(await r.arrayBuffer()));
    seen.set(url, name);
  }
  out += b.replace(url, '/fonts/' + seen.get(url)).replace(/\s*unicode-range:[^;]*;/,'') + '\n';
}
fs.writeFileSync('fonts.css', out);
console.log(blocks.length, 'faces', seen.size, 'files');
