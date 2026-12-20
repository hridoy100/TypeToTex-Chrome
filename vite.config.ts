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
      server.middlewares.use("/busytex", (req, res, next) => {
        const file = normalize(join(dir, decodeURIComponent((req.url ?? "/").split("?")[0])));
        if (!file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) return next();
        res.setHeader("content-type", types[extname(file)] ?? "application/octet-stream");
        createReadStream(file).pipe(res);
      });
    },
  };
}

export default defineConfig({
  plugins: [svelte(), busytex()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  clearScreen: false,
  server: { port: 5310, strictPort: true },
  // Relative URLs, so the build works from the extension's root.
  base: "./",
  build: {
    target: "es2022",
    outDir: "dist-extension",
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
    // The editor, and the panel shown on top of Overleaf projects.
    rollupOptions: { input: { main: "index.html", overleaf: "overleaf.html" } },
  },
  worker: { format: "iife" },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
