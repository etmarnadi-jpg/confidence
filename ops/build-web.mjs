// Builds the front end (web/, Vite + Preact) for one Worker (FULL-BUILD-SPEC §1.1):
//   npm run build:web       → web/dist       (live Worker: no dev routes)
//   npm run build:web:test  → web/dist-test  (test Worker: VITE_DEV_ROUTES=1, /dev/components)
// `npm run deploy` / `deploy:test` run the matching one first, so a deploy always
// ships the build made for its own Worker. Installs web/node_modules if missing.
// Both output folders are git-ignored.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(app, "web");
const test = process.argv.includes("--test");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";

function run(args) {
  const r = spawnSync(npm, args, { cwd: web, stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

if (!existsSync(join(web, "node_modules"))) run(["ci"]);
run(["run", test ? "build:test" : "build"]);
console.log(`built ${test ? "web/dist-test (test build, dev routes)" : "web/dist (live build)"}`);
