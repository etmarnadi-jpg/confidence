// The actual route table of the Worker, for API.md (ops/gen-api.ts) and the
// hardening audit (test/unit/routes.test.ts).
//
// 1. Bundles src/app.ts with esbuild (the same code the Worker runs) and reads
//    Hono's `app.routes`: every method + path, and the middleware in front of
//    each one (requireAuth, requireAge, requireAdmin, requireAdminToken, rateLimit).
// 2. Reads each route's handler source in src/routes/*.ts for its comment and
//    the zod schema it validates the body / query with.
// Pure Node + esbuild (already in node_modules through wrangler). No network.
import { build } from "esbuild";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const APP_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");

export interface Route {
  method: string;
  path: string;
  middleware: string[];
  auth: string;
  rate_limit: string;
  file: string | null;
  comment: string;
  body_schema: string | null;
  query_schema: string | null;
  reads_body: boolean;
  reads_query: string[];
  source: string;
}

interface HonoRoute {
  method: string;
  path: string;
  handler: { name?: string };
}

/** Bundles the app and returns Hono's route table plus the rate-limit buckets. */
async function loadApp(): Promise<{ routes: HonoRoute[]; bucketFor: (m: string, p: string) => string; limits: Record<string, number>; limiter: Record<string, string> }> {
  const outfile = join(APP_DIR, "log", "route-table.bundle.mjs");
  await build({
    stdin: {
      contents: `export { app } from "./src/app.ts"; export { bucketFor, LIMITS, LIMITER } from "./src/lib/ratelimit.ts";`,
      resolveDir: APP_DIR,
      loader: "ts",
    },
    bundle: true,
    platform: "node",
    format: "esm",
    outfile,
    keepNames: true,
    logLevel: "error",
  });
  const mod = await import(pathToFileURL(outfile).href + `?t=${Date.now()}`);
  return { routes: mod.app.routes, bucketFor: mod.bucketFor, limits: mod.LIMITS, limiter: mod.LIMITER };
}

/** Does a `use()` path cover this route path? Hono: "/a/*" covers "/a" and everything under it. */
function covers(usePath: string, path: string): boolean {
  if (usePath === "*" || usePath === "/*") return true;
  if (usePath.endsWith("/*")) {
    const base = usePath.slice(0, -2);
    return path === base || path.startsWith(base + "/");
  }
  return usePath === path;
}

// ------------------------------------------------------------------ source reading

/** Text from `open` (an index of "(" "{" "[") to its matching closer, strings and comments skipped. */
function balanced(src: string, open: number): string {
  const pairs: Record<string, string> = { "(": ")", "{": "}", "[": "]" };
  const stack: string[] = [];
  for (let i = open; i < src.length; i++) {
    const ch = src[i]!;
    if (ch === '"' || ch === "'" || ch === "`") {
      const q = ch;
      for (i++; i < src.length && src[i] !== q; i++) if (src[i] === "\\") i++;
      continue;
    }
    if (ch === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    if (pairs[ch]) stack.push(pairs[ch]!);
    else if (ch === ")" || ch === "}" || ch === "]") {
      stack.pop();
      if (!stack.length) return src.slice(open, i + 1);
    }
  }
  return src.slice(open);
}

/** The first argument text of a call whose "(" is at `open`, up to the first top-level comma. */
function args(src: string, open: number): string[] {
  const inner = balanced(src, open).slice(1, -1);
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]!;
    if (ch === '"' || ch === "'" || ch === "`") {
      const q = ch;
      let j = i + 1;
      for (; j < inner.length && inner[j] !== q; j++) if (inner[j] === "\\") j++;
      cur += inner.slice(i, j + 1);
      i = j;
      continue;
    }
    if ("({[".includes(ch)) depth++;
    if (")}]".includes(ch)) depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const ALL_SOURCES: { file: string; text: string }[] = [];
function sources(): { file: string; text: string }[] {
  if (ALL_SOURCES.length) return ALL_SOURCES;
  const walk = (rel: string) => {
    for (const f of readdirSync(join(APP_DIR, rel), { withFileTypes: true })) {
      if (f.isDirectory()) walk(join(rel, f.name));
      else if (f.name.endsWith(".ts")) ALL_SOURCES.push({ file: join(rel, f.name), text: readFileSync(join(APP_DIR, rel, f.name), "utf8") });
    }
  };
  walk("src");
  return ALL_SOURCES;
}

/** `const NAME = …;` in the given file first, then any exported one in src/. */
function definition(name: string, file: string): string | null {
  const re = new RegExp(`(?:export\\s+)?const\\s+${name}\\s*(?::[^=]+)?=\\s*`, "m");
  const order = [...sources().filter((s) => s.file === file), ...sources().filter((s) => s.file !== file)];
  for (const s of order) {
    const m = re.exec(s.text);
    if (!m) continue;
    let i = m.index + m[0].length;
    let text = "";
    // Expression up to the top-level ";" (or end of line when none).
    let depth = 0;
    for (; i < s.text.length; i++) {
      const ch = s.text[i]!;
      if ("({[".includes(ch)) {
        const b = balanced(s.text, i);
        text += b;
        i += b.length - 1;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") {
        let j = i + 1;
        for (; j < s.text.length && s.text[j] !== ch; j++) if (s.text[j] === "\\") j++;
        text += s.text.slice(i, j + 1);
        i = j;
        continue;
      }
      if (ch === ";" && depth === 0) break;
      text += ch;
    }
    return text.trim();
  }
  return null;
}

/** Resolves identifiers in a schema expression once (so `z.object({ image, save })` shows what image and save are). */
function schemaText(expr: string, file: string): string {
  const id = /^[A-Za-z_$][\w$]*$/.test(expr) ? expr : null;
  const main = id ? (definition(id, file) ?? expr) : expr;
  const helpers: string[] = [];
  const seen = new Set<string>();
  // Shorthand properties and bare identifiers used as values: `{ image, save }`, `: hhmm`, `z.array(goal)`.
  const refs = main.matchAll(/(?<![.\w$"'])([a-z][A-Za-z0-9_]*)(?=\s*[,})\].]|\s*$)/g);
  const KNOWN = new Set(["z", "true", "false", "null", "undefined", "optional", "nullable", "strict", "min", "max", "int", "trim"]);
  for (const r of refs) {
    const n = r[1]!;
    if (KNOWN.has(n) || seen.has(n)) continue;
    const d = definition(n, file);
    if (d && d.length < 600 && /\bz\s*\./.test(d)) {
      seen.add(n);
      helpers.push(`const ${n} = ${d};`);
    }
  }
  const text = helpers.length ? `${helpers.join("\n")}\n${main}` : main;
  return text.replace(/\n{2,}/g, "\n").replace(/\n[ \t]+/g, "\n  ");
}

interface Decl {
  method: string;
  path: string;
  file: string;
  comment: string;
  source: string;
}

function declarations(): Decl[] {
  const out: Decl[] = [];
  const re = /^\s*\w+\.(get|post|put|patch|delete)\(\s*"([^"]+)"/gm;
  for (const s of sources().filter((x) => x.file.startsWith(join("src", "routes")))) {
    const hits = [...s.text.matchAll(re)];
    hits.forEach((m, k) => {
      const start = m.index!;
      const open = s.text.indexOf("(", start);
      const source = balanced(s.text, open);
      // Comment lines just above the declaration.
      const before = s.text.slice(0, start).split("\n");
      if (before[before.length - 1]?.trim() === "") before.pop();
      const comment: string[] = [];
      for (let i = before.length - 1; i >= 0; i--) {
        const l = before[i]!.trim();
        if (/^\/\/\s*-{3,}/.test(l)) break; // a "// ---- section" rule, not about this route
        if (l.startsWith("//")) comment.unshift(l.replace(/^\/\/\s?/, ""));
        else break;
      }
      void k;
      out.push({ method: m[1]!.toUpperCase(), path: m[2]!, file: s.file, comment: comment.join(" "), source });
    });
  }
  return out;
}

function authLabel(mw: string[], path: string): string {
  if (mw.includes("requireAdminToken")) return "ADMIN_TOKEN (Bearer)";
  if (mw.includes("requireAdmin")) return "admin (Bearer ADMIN_TOKEN, an admin's session, or the adm cookie)";
  if (mw.includes("requireAuth") && mw.includes("requireAge")) return "session + 18+ confirmed";
  if (mw.includes("requireAuth")) return "session";
  if (path.startsWith("/api/signed/")) return "none (the signed link is the pass: exp + sig, 1 h)";
  if (path.startsWith("/api/test/")) return "none (test Worker only; 404 on the live Worker)";
  return "none";
}

export async function routeTable(): Promise<Route[]> {
  const { routes, bucketFor, limits, limiter } = await loadApp();
  const mws = routes.filter((r) => r.method === "ALL");
  const decls = declarations();
  const seen = new Set<string>();
  const out: Route[] = [];
  for (const r of routes) {
    if (r.method === "ALL") continue;
    const key = `${r.method} ${r.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const middleware = [
      ...new Set(
        mws
          .filter((m) => covers(m.path, r.path))
          .map((m) => m.handler.name ?? "")
          .filter(Boolean),
      ),
    ];
    // Handler-level middleware: extra entries for the same method + path.
    for (const x of routes.filter((y) => y.method === r.method && y.path === r.path)) if (x.handler.name && /^require|^rateLimit/.test(x.handler.name)) middleware.push(x.handler.name);
    const d = decls.find((x) => x.method === r.method && x.path === r.path) ?? null;
    const src = d?.source ?? "";
    let body_schema: string | null = null;
    let query_schema: string | null = null;
    for (const m of src.matchAll(/\bbody\(\s*c\s*,/g)) {
      const a = args(src, m.index! + 4);
      if (a[1] && !body_schema) body_schema = schemaText(a[1], d!.file);
    }
    for (const m of src.matchAll(/\bcheck\(/g)) {
      const a = args(src, m.index! + 5);
      if (!a[0] || !a[1]) continue;
      if (/c\.req\.query|query\(/.test(a[1])) query_schema ??= schemaText(a[0], d!.file);
      else body_schema ??= schemaText(a[0], d!.file);
    }
    for (const m of src.matchAll(/\bquery\(\s*c\s*,/g)) {
      const a = args(src, m.index! + 5);
      if (a[1]) query_schema ??= schemaText(a[1], d!.file);
    }
    for (const m of src.matchAll(/(\w+)\.safeParse\(\s*c\.req\.query\(\)/g)) query_schema ??= schemaText(m[1]!, d!.file);
    const reads_query = [...new Set([...src.matchAll(/c\.req\.query\(\s*"([^"]+)"/g)].map((m) => m[1]!))];
    const bucket = bucketFor(r.method, r.path);
    out.push({
      method: r.method,
      path: r.path,
      middleware,
      auth: authLabel(middleware, r.path),
      // R11: which limiter each route has (D1 for auth and model routes, in memory for the rest).
      rate_limit: middleware.includes("rateLimit") ? `${bucket}: ${limits[bucket]}/min per IP (${limiter[bucket]})` : "none",
      file: d?.file ?? null,
      comment: d?.comment ?? "",
      body_schema,
      query_schema,
      reads_body: /c\.req\.(json|text|parseBody|arrayBuffer|formData|blob)\(|\bbody\(\s*c|readAvatarBody|await c\.req\.raw/.test(src),
      reads_query,
      source: src,
    });
  }
  return out;
}

// ------------------------------------------------------------------ hardening audit

/** Routes that §4 lets through without a session. */
export const PUBLIC = new Set([
  "GET /api/health",
  "GET /status",
  "GET /api/quiz",
  "GET /api/legal/terms",
  "GET /api/legal/privacy",
  "POST /api/auth/code",
  "POST /api/auth/code/verify",
  "POST /api/auth/login",
  // Fix round 1 (R1-14): the landing page names who sent a friend's invite link.
  "GET /api/auth/invite",
  // 8.37: the owner dashboard's password check and its cookie clear (no session).
  "POST /api/admin/unlock",
  "POST /api/admin/lock",
  "GET /api/signed/progress-photos/:id",
  "POST /api/test/push-sink/:id",
  "GET /api/test/push-sink/:id",
]);

/** §4.2: signed in but no 18+ gate (auth itself, profile, export, delete). */
export function ageExempt(path: string): boolean {
  return path.startsWith("/api/auth/") || path === "/api/profile" || path.startsWith("/api/profile/") || path === "/api/export" || path === "/api/account";
}

/** Routes that read a body that is not JSON, and why that is fine. */
export const BODY_EXEMPT: Record<string, string> = {
  "POST /api/test/push-sink/:id": "the encrypted Web Push body (bytes, test Worker only)",
};

export interface Gap {
  route: string;
  problem: string;
}

export function audit(routes: Route[]): Gap[] {
  const gaps: Gap[] = [];
  for (const r of routes) {
    const key = `${r.method} ${r.path}`;
    const admin = r.middleware.includes("requireAdmin") || r.middleware.includes("requireAdminToken");
    const signedIn = r.middleware.includes("requireAuth") || admin;
    if (!r.file) gaps.push({ route: key, problem: "handler source not found in src/routes" });
    if (!r.middleware.includes("rateLimit")) gaps.push({ route: key, problem: "not rate-limited" });
    if (!signedIn && !PUBLIC.has(key)) gaps.push({ route: key, problem: "no auth middleware and not on the public list" });
    if (PUBLIC.has(key) && signedIn) gaps.push({ route: key, problem: "on the public list but requires auth" });
    if (r.middleware.includes("requireAuth") && !r.middleware.includes("requireAge") && !ageExempt(r.path)) gaps.push({ route: key, problem: "signed in but no 18+ gate" });
    if (r.reads_body && !r.body_schema && !BODY_EXEMPT[key]) gaps.push({ route: key, problem: "reads a body without a zod schema" });
    if (r.reads_query.length && !r.query_schema) gaps.push({ route: key, problem: `reads ?${r.reads_query.join("&")} without a zod schema` });
    if (/c\.json\(\s*\{\s*error\b/.test(r.source) || /\bc\.text\([^)]*,\s*[45]\d\d/.test(r.source)) gaps.push({ route: key, problem: "an error answer not built by fail() (§2 shape)" });
  }
  return gaps;
}
