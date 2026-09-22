// Phase 6 hardening audit over the Worker's real route table (ops/route-table.ts):
// every route rate-limited; every non-public route behind a session / admin check;
// the 18+ gate on everything except §4.2's exemptions; zod on every body and query
// string; errors only in the §2 shape; and every route §4 of the spec names exists.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { APP_DIR, audit, PUBLIC, routeTable } from "../../ops/route-table.ts";

const routes = await routeTable();

test("route table: every route found in the source, no hardening gaps", () => {
  assert.ok(routes.length > 100, `only ${routes.length} routes`);
  assert.deepEqual(audit(routes), []);
});

test("route table: the public list is exactly the routes without auth", () => {
  const open = routes.filter((r) => !r.middleware.some((m) => /^require/.test(m))).map((r) => `${r.method} ${r.path}`);
  assert.deepEqual(open.sort(), [...PUBLIC].sort());
});

test("route table: every §4 route of BACKEND-SPEC.md exists", { skip: !existsSync(join(APP_DIR, "..", "BACKEND-SPEC.md")) }, () => {
  const spec = readFileSync(join(APP_DIR, "..", "BACKEND-SPEC.md"), "utf8");
  const s4 = spec.slice(spec.indexOf("## 4. API"), spec.indexOf("## 5."));
  const have = new Set(routes.map((r) => `${r.method} ${r.path.replace(/:\w+/g, ":x")}`));
  const missing: string[] = [];
  let named = 0;
  for (const m of s4.matchAll(/`((?:GET|POST|PUT|PATCH|DELETE)(?:\/(?:GET|POST|PUT|PATCH|DELETE))*) (\/[^ `?]+)/g)) {
    // "`POST /api/challenges/:id/accept|decline`" names two paths.
    const path = m[2]!;
    const last = path.split("/").pop()!;
    const paths = last.includes("|") ? last.split("|").map((l) => path.replace(/[^/]+$/, l)) : [path];
    for (const method of m[1]!.split("/"))
      for (const p of paths) {
        named++;
        if (!have.has(`${method} ${p.replace(/:\w+/g, ":x")}`)) missing.push(`${method} ${p}`);
      }
  }
  assert.ok(named >= 100, `only ${named} routes read from §4`);
  assert.deepEqual(missing, []);
});
