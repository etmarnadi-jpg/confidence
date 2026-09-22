// `npm test`                 → unit tests (node --test, §6/§7 formulas and helpers)
// `npm test -- --url <URL>`  → unit tests, then the API suite against <URL>
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const unit = readdirSync(join(here, "unit"))
  .filter((f) => f.endsWith(".test.ts"))
  .map((f) => join(here, "unit", f));

console.log("# unit tests");
const u = spawnSync(process.execPath, ["--test", "--test-reporter=spec", ...unit], { stdio: "inherit" });
let code = u.status ?? 1;

if (args.includes("--url") || args.some((a) => a.startsWith("--url="))) {
  console.log("\n# API suite");
  const a = spawnSync(process.execPath, [join(here, "api.test.ts"), ...args], { stdio: "inherit" });
  code = code || (a.status ?? 1);
}
process.exit(code);
