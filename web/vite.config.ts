import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import preact from "@preact/preset-vite";

const here = fileURLToPath(new URL(".", import.meta.url));

/** Every file in a folder, as site paths ("/assets/index-abc.js"). */
function listFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const abs = join(dir, name);
      if (statSync(abs).isDirectory()) walk(abs);
      else out.push("/" + relative(root, abs).split(sep).join("/"));
    }
  };
  walk(root);
  return out;
}

/**
 * Writes sw.js after the build from what the build really wrote (FULL-BUILD-SPEC §1.9):
 * the shell "/", every hashed JS/CSS file, /fonts, the icons and the manifest.
 */
function serviceWorker(): Plugin {
  let outDir = "dist";
  return {
    name: "confidence-sw",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    writeBundle() {
      const root = join(here, outDir);
      const files = listFiles(root).filter((p) => p !== "/index.html" && p !== "/sw.js");
      const precache = ["/", ...files];
      const hash = createHash("sha256");
      for (const p of ["/index.html", ...files]) hash.update(p).update(readFileSync(join(root, p)));
      const version = hash.digest("hex").slice(0, 12);
      const src = readFileSync(join(here, "src", "sw.js"), "utf8")
        .replace('"__VERSION__"', JSON.stringify(version))
        .replace("__PRECACHE__", JSON.stringify(precache));
      writeFileSync(join(root, "sw.js"), src);
    },
  };
}

// `npm run dev`: the dev server passes /api and /status to the TEST Worker, so the
// pages run against real routes (or add ?mock=1 for sample data).
const TEST_WORKER = "https://confidence-test.etmarnadi.workers.dev";

export default defineConfig({
  plugins: [preact(), serviceWorker()],
  server: {
    proxy: {
      "/api": { target: TEST_WORKER, changeOrigin: true },
      "/status": { target: TEST_WORKER, changeOrigin: true },
    },
  },
  build: {
    sourcemap: false,
    emptyOutDir: true,
    assetsInlineLimit: 0,
    // esbuild keeps rgba(0, 0, 0, .72) as written (lightningcss rewrites it to an 8-digit hex).
    cssMinify: "esbuild",
  },
});
