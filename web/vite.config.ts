import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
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
      // _headers (R1-28) is read by Cloudflare, never served: it must not be precached.
      const files = listFiles(root).filter((p) => p !== "/index.html" && p !== "/sw.js" && p !== "/_headers");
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

/**
 * 8.34 / BH-04: the LIVE build carries no sample data. `?mock=` and `?state=` work only
 * in the test build (VITE_DEV_ROUTES=1, src/data/mode.ts); here every import of
 * src/mock.ts is swapped for a module whose exports are all `undefined`, so none of
 * its rows reach web/dist. Code that reads it runs only behind isMock() /
 * forcedState() / DEV_SWITCHES, which are false in the live build.
 */
function liveWithoutMock(): Plugin {
  const mockFile = join(here, "src", "mock.ts");
  const STUB = "\0confidence-mock-live";
  return {
    name: "confidence-no-mock",
    apply: "build",
    enforce: "pre",
    resolveId(source, importer) {
      if (process.env.VITE_DEV_ROUTES === "1" || !importer || !/(^|\/)mock(\.ts)?$/.test(source)) return null;
      const abs = resolve(dirname(importer), source.endsWith(".ts") ? source : `${source}.ts`);
      return abs === mockFile ? STUB : null;
    },
    load(id) {
      if (id !== STUB) return null;
      const names = [...readFileSync(mockFile, "utf8").matchAll(/^export (?:const|function|let) (\w+)/gm)].map((m) => m[1]);
      return names.map((n) => `export const ${n} = undefined;`).join("\n") + "\nexport const marketing = undefined;\n";
    },
  };
}

// `npm run dev`: the dev server passes /api and /status to the TEST Worker, so the
// pages run against real routes (or add ?mock=1 for sample data).
const TEST_WORKER = "https://confidence-test.ethannikhil661.workers.dev";

export default defineConfig({
  plugins: [liveWithoutMock(), preact(), serviceWorker()],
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
