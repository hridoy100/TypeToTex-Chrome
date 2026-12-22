import { defineConfig, type Plugin } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import pkg from "./package.json" with { type: "json" };

// The TeX engine (vendor/busytex, fetched by `npm run assets`) is served at
// /busytex/ in development; scripts/extension.mjs copies it into the build.
function busytex(): Plugin {
  const dir = join(import.meta.dirname, "vendor/busytex");
  const types: Record<string, string> = { ".js": "text/javascript", ".wasm": "application/wasm" };
  return {
    name: "busytex",
    configureServer(server) {
      server.middlewares.use("/busytex", serve);
    },
    // `npm run eval` serves the eval build with `vite preview`.
    configurePreviewServer(server) {
      server.middlewares.use("/busytex", serve);
    },
  };
  function serve(req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse, next: () => void) {
    const file = normalize(join(dir, decodeURIComponent((req.url ?? "/").split("?")[0])));
    if (!file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) return next();
    res.setHeader("content-type", types[extname(file)] ?? "application/octet-stream");
    createReadStream(file).pipe(res);
  }
}

// The extension's own content security policy, so the eval build runs under the same rules.
const EXTENSION_CSP = "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'";

export default defineConfig(({ mode }) => ({
  plugins: [svelte(), busytex()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  clearScreen: false,
  server: { port: 5310, strictPort: true },
  preview: { port: 5311, strictPort: true, headers: { "Content-Security-Policy": EXTENSION_CSP } },
  // Relative URLs, so the build works from the extension's root.
  base: "./",
  build: {
    target: "es2022",
    outDir: mode === "eval" ? "dist-eval" : "dist-extension",
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
    // The editor, and the panel shown on top of Overleaf projects. The eval
    // build (npm run eval) adds pages for measuring AI Fix and for trying the
    // app with a test folder; they never go into the zip.
    rollupOptions: {
      input: mode === "eval"
        ? { main: "index.html", overleaf: "overleaf.html", "ai-eval": "ai-eval.html", "app-test": "app-test.html", "vision-eval": "vision-eval.html", "ask-eval": "ask-eval.html" }
        // npm run build:measure: the extension with the test page, to measure the models it has downloaded.
        : { main: "index.html", overleaf: "overleaf.html", ...(mode === "measure" && { "vision-eval": "vision-eval.html", "ask-eval": "ask-eval.html" }) },
    },
  },
  worker: { format: "iife" },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
}));
