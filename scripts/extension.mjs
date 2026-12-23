// Turns the web build in dist-extension/ into a browser extension: adds the
// manifest (with the app's version), the background script, icons and the
// TeX engine from vendor/busytex, then zips it.
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { EXTRA_PACK, FILES } from "./busytex-files.mjs";

const out = "dist-extension";
const version = JSON.parse(readFileSync("package.json", "utf8")).version;
for (const f of ["background.js", "overleaf.js", "overleaf-main.js", "icon-32.png", "icon-128.png"]) cpSync(`extension/${f}`, `${out}/${f}`);
const manifest = JSON.parse(readFileSync("extension/manifest.json", "utf8"));
manifest.version = version;
writeFileSync(`${out}/manifest.json`, JSON.stringify(manifest, null, 2) + "\n");

const missing = [...FILES, EXTRA_PACK].filter((f) => !existsSync(`vendor/busytex/${f}`));
if (missing.length) {
  console.error(`The TeX engine is missing (${missing.join(", ")}). Run \`npm run assets\` first.`);
  process.exit(1);
}
for (const f of [...FILES, EXTRA_PACK]) cpSync(`vendor/busytex/${f}`, `${out}/busytex/${f}`);
cpSync("vendor-notices/BUSYTEX-LICENSE.txt", `${out}/busytex/LICENSE.txt`);

if (process.argv.includes("--no-zip")) {
  console.log(`Built ${out}/ with the test page (version ${version}); the .zip is unchanged`);
  process.exit(0);
}
try {
  // zip adds to a file that's there, which would keep every earlier build's files.
  rmSync("TypeToTeX-Extension.zip", { force: true });
  execFileSync("zip", ["-qr", "../TypeToTeX-Extension.zip", "."], { cwd: out });
  console.log(`Built ${out}/ and TypeToTeX-Extension.zip (version ${version})`);
} catch {
  console.log(`Built ${out}/ (version ${version}); zip not available, so no .zip`);
}
