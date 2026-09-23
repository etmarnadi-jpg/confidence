// The searches of design spec §14.3–14.4 as FULL-BUILD-SPEC §8.20 words them,
// plus the watermark searches, over web/src, web/index.html, web/public and the
// built folders. Prints every hit; exits 1 if there is any.
//   node scripts/check-style.mjs
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { userInfo } from "node:os";

const web = fileURLToPath(new URL("..", import.meta.url));
const roots = ["src", "index.html", "public", "dist", "dist-test"].map((r) => join(web, r)).filter(existsSync);
const TEXT = /\.(css|ts|tsx|js|mjs|html|json|webmanifest)$/;

const files = [];
const walk = (p) => {
  if (statSync(p).isDirectory()) for (const n of readdirSync(p)) walk(join(p, n));
  else if (TEXT.test(p)) files.push(p);
};
roots.forEach(walk);

const ALLOWED_HEX = new Set(["#000000", "#0c0d0c", "#131412", "#1c1d1b", "#f3f3f1", "#8b8b86", "#555550", "#3ce081", "#0f2117", "#000", "#fff"]);
const user = userInfo().username;
const hits = [];
const hit = (f, what, line) => hits.push(`${relative(web, f)}: ${what}: ${line.trim().slice(0, 160)}`);

for (const f of files) {
  const src = readFileSync(f, "utf8");
  const isCss = f.endsWith(".css");
  const lines = src.split("\n");
  lines.forEach((line) => {
    // border: only border-radius, border-collapse, border-spacing, box-sizing: border-box, border: 0.
    const b = line.replace(/border-(radius|collapse|spacing)/g, "").replace(/box-sizing:\s*border-box/g, "").replace(/border:\s*0(?![.\d])/g, "");
    if (/border/i.test(b) && (isCss || /style|css|border[A-Z:-]/.test(b))) hit(f, "border", line);
    if (/box-shadow|boxShadow|gradient|backdrop-filter|backdropFilter|text-shadow|textShadow/i.test(line)) hit(f, "banned property", line);
    if (/<hr[\s>/]/i.test(line)) hit(f, "<hr>", line);
    for (const m of line.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
      if (!ALLOWED_HEX.has(m[0].toLowerCase())) hit(f, `hex ${m[0]}`, line);
    }
    for (const m of line.matchAll(/%23([0-9a-fA-F]{3,8})/g)) {
      if (!ALLOWED_HEX.has(`#${m[1].toLowerCase()}`)) hit(f, `hex %23${m[1]}`, line);
    }
    // TODO notes are upper case; the API's task status "todo" (API.md) is not one.
    if (/console\.(log|debug|info|warn|error)|Test User|Made with|Built with|Powered by|generator/i.test(line) || /\bTODO\b/.test(line)) hit(f, "watermark or log", line);
    if (/critique/i.test(line)) hit(f, "the word Critique", line);
    if (user && line.toLowerCase().includes(user.toLowerCase())) hit(f, "the Mac user's name", line);
    if (/\/home\//.test(line)) hit(f, "a home path", line);
  });
  // outline only inside :focus-visible rules.
  if (isCss) {
    for (const m of src.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
      if (/outline/.test(m[2]) && !/:focus-visible/.test(m[1])) hit(f, "outline outside :focus-visible", `${m[1].trim()} { ${m[2].trim()} }`);
    }
  } else if (/outline/.test(src)) {
    src.split("\n").filter((l) => /outline/.test(l)).forEach((l) => hit(f, "outline in a script", l));
  }
  if (f.endsWith(".map")) hit(f, "source map", "");
}
for (const r of roots) {
  const maps = [];
  const w = (p) => {
    if (statSync(p).isDirectory()) for (const n of readdirSync(p)) w(join(p, n));
    else if (p.endsWith(".map")) maps.push(p);
  };
  w(r);
  maps.forEach((m) => hits.push(`${relative(web, m)}: source map file`));
}

console.log(`checked ${files.length} files in ${roots.map((r) => relative(web, r)).join(", ")}`);
if (hits.length) {
  console.log(hits.join("\n"));
  process.exit(1);
}
console.log("0 hits");
