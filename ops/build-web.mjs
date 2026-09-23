// Phase A placeholder build (BACKEND-REST-SPEC R5). Until Phase B replaces this
// script with the Vite builds, each Worker's asset folder holds one line:
//   npm run build:web       → web/dist/index.html       (live Worker)
//   npm run build:web:test  → web/dist-test/index.html  (test Worker)
// `npm run deploy` / `deploy:test` run the matching one first, so a deploy always
// ships the build made for its own Worker. Both folders are git-ignored.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const test = process.argv.includes("--test");
const out = join(app, "web", test ? "dist-test" : "dist");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "index.html"), "<!doctype html><title>Confidence</title>Confidence\n");
console.log(`wrote ${test ? "web/dist-test" : "web/dist"}/index.html (placeholder)`);
