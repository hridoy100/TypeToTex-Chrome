// Downloads the pinned BusyTeX WebAssembly build (TeX Live compiled to wasm)
// into vendor/busytex/, plus the extra TeX packages in EXTRAS, which are packed
// into vendor/busytex/texmf-extra.pack. Every download is checked against
// scripts/busytex.sha256, so a changed or corrupted file stops the build
// instead of shipping. Run with --record to (re)write the checksums.
//
// BusyTeX: https://github.com/busytex/busytex (MIT for its scripts; the
// binaries contain TeX Live, under TeX Live's own licences).
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { EXTRA_PACK, EXTRAS, FILES, RELEASE } from "./busytex-files.mjs";

const BASE = `https://github.com/busytex/busytex/releases/download/${RELEASE}`;
const OUT = "vendor/busytex";
const EXTRA_DIR = "vendor/extras";

const sumsFile = new URL("./busytex.sha256", import.meta.url);
const sums = new Map(
  existsSync(sumsFile)
    ? readFileSync(sumsFile, "utf8").trim().split("\n").filter(Boolean).map((l) => l.split(/\s+/).reverse())
    : [],
);
const record = process.argv.includes("--record");
const recorded = [];
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

/** Download `url` to `path` unless a file with the right checksum is already there. */
async function fetchChecked(name, url, path) {
  let buf = existsSync(path) ? readFileSync(path) : null;
  if (buf && sums.get(name) === sha256(buf)) {
    recorded.push(`${sums.get(name)}  ${name}`);
    return false;
  }
  process.stdout.write(`Downloading ${name} … `);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  buf = Buffer.from(await res.arrayBuffer());
  const got = sha256(buf);
  if (!record && sums.get(name) !== got) throw new Error(`${name}: checksum ${got} doesn't match scripts/busytex.sha256`);
  writeFileSync(path, buf);
  recorded.push(`${got}  ${name}`);
  console.log(`${(buf.length / 1048576).toFixed(1)} MB`);
  return true;
}

mkdirSync(OUT, { recursive: true });
mkdirSync(EXTRA_DIR, { recursive: true });
for (const name of FILES) await fetchChecked(name, `${BASE}/${name}`, `${OUT}/${name}`);

// Extras: unzip each TDS archive's tex/ folder and pack them all together.
// Pack format: 4-byte little-endian header length, a JSON header of
// [path, size] pairs (paths relative to a texmf tree), then the file bytes.
let changed = !existsSync(`${OUT}/${EXTRA_PACK}`);
for (const { name, url } of EXTRAS) changed = (await fetchChecked(name, url, `${EXTRA_DIR}/${name}`)) || changed;
if (changed) {
  const tree = `${EXTRA_DIR}/texmf`;
  rmSync(tree, { recursive: true, force: true });
  mkdirSync(tree, { recursive: true });
  for (const { name } of EXTRAS) execFileSync("unzip", ["-q", "-o", `${EXTRA_DIR}/${name}`, "tex/*", "-d", tree]);
  const files = [];
  const walk = (dir) => {
    for (const n of readdirSync(dir).sort()) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) walk(p);
      else files.push(p);
    }
  };
  walk(tree);
  const bodies = files.map((f) => readFileSync(f));
  const header = Buffer.from(JSON.stringify(files.map((f, i) => [relative(tree, f), bodies[i].length])));
  const len = Buffer.alloc(4);
  len.writeUInt32LE(header.length);
  writeFileSync(`${OUT}/${EXTRA_PACK}`, Buffer.concat([len, header, ...bodies]));
  console.log(`Packed ${files.length} extra TeX files into ${OUT}/${EXTRA_PACK}`);
}

if (record) writeFileSync(sumsFile, recorded.join("\n") + "\n");
console.log(`BusyTeX is in ${OUT}/`);
