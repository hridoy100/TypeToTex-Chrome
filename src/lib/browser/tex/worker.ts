/// <reference lib="webworker" />
// Runs TeX (BusyTeX: TeX Live compiled to WebAssembly) in a worker so the editor
// stays responsive. BusyTeX's BusytexPipeline loads the engine and the bundled
// TeX packages; the passes, flags and outputs are decided here, so builds get
// SyncTeX, file:line errors, draft mode and Fast builds like the desktop app.
import type { Engine } from "../../api";
import type { CompileJob, CompileResult, WorkerReply } from "./protocol";
import { PACKAGES } from "./protocol";

declare const self: DedicatedWorkerGlobalScope;
declare function importScripts(...urls: string[]): void;
// Provided by busytex_pipeline.js (MIT, https://github.com/busytex/busytex).
declare const BusytexPipeline: any;

const BASE = "/busytex/";
const PROJECT = "/home/web_user/project_dir";

let modulePromise: Promise<any> | null = null;

function post(msg: WorkerReply, transfer: Transferable[] = []) {
  self.postMessage(msg, transfer);
}

function load(): Promise<any> {
  if (modulePromise) return modulePromise;
  importScripts(BASE + "busytex_pipeline.js");
  const packages = PACKAGES.map((p) => BASE + p + ".js");
  const pipeline = new BusytexPipeline(
    BASE + "busytex.js",
    BASE + "busytex.wasm",
    packages,
    packages,
    [],
    () => {},
    () => {},
    true,
    BusytexPipeline.ScriptLoaderWorker,
  );
  // BusyTeX logs every step to the console; keep the worker quiet.
  pipeline.print = () => {};
  // The engine reads its environment once, as it starts. BusyTeX copies this
  // object into it a moment later (in preRun), so change it right away.
  const env = pipeline.env;
  Object.assign(env, {
    // Stop TeX from wrapping log lines at 79 characters, which would split messages.
    max_print_line: "10000",
    error_line: "254",
    half_error_line: "238",
    // TeX Live, then BusyTeX's package sets, then our extras. The braces make
    // texmf.cnf's "!!$TEXMFDIST" mark every tree as index-only: TeX looks a file
    // up in each tree's ls-R and never walks its folders. (BusyTeX's own
    // "a:b" form marked only the first, and walking the 900 folders of the
    // package sets for each lookup made a build several times slower.)
    TEXMFDIST: `{${TREES.join(",")}}`,
    // pdfTeX and xdvipdfmx both read pdftex.map: find the joined one first.
    TEXFONTMAPS: `${MAP_DIR}:`,
  });
  // BusyTeX logs every file TeX opens to /tmp, which only grows; we don't read it.
  delete env.TEXMFLOG;
  const extras = fetch(BASE + "texmf-extra.pack").then((r) => (r.ok ? r.arrayBuffer() : null));
  modulePromise = Promise.all([pipeline.Module, extras]).then(([Module, pack]: [any, ArrayBuffer | null]) => {
    if (pack) {
      unpack(Module, pack, EXTRA_TREE);
      joinFontMaps(Module);
    }
    for (const tree of TREES) indexTree(Module, tree);
    return Module;
  });
  return modulePromise;
}

/** Where TeX packages missing from BusyTeX's sets (PGF/TikZ) are unpacked. */
const EXTRA_TREE = "/texmf-extra";

/** TeX trees, searched in this order: TeX Live, BusyTeX's package sets, our extras. */
const TREES = ["/texlive/texmf-dist", "/texmf/texmf-dist", EXTRA_TREE];

/** Write a tree's file index (ls-R), as mktexlsr would, if it has none. Takes a few ms. */
function indexTree(Module: any, root: string) {
  const { FS } = Module;
  if (!FS.analyzePath(root).exists || FS.analyzePath(`${root}/ls-R`).exists) return;
  const lines = ["% ls-R -- filename database for kpathsea; do not change this line."];
  const walk = (rel: string) => {
    const abs = rel ? `${root}/${rel}` : root;
    const subs: string[] = [];
    lines.push("", `./${rel}:`);
    for (const name of FS.readdir(abs) as string[]) {
      if (name === "." || name === "..") continue;
      lines.push(name);
      if (FS.isDir(FS.stat(`${abs}/${name}`).mode)) subs.push(rel ? `${rel}/${name}` : name);
    }
    subs.forEach(walk);
  };
  walk("");
  FS.writeFile(`${root}/ls-R`, lines.join("\n") + "\n");
}

/** Where the joined font map goes, searched before TeX Live's own. */
// Outside EXTRA_TREE: TeX looks only at the file index (ls-R) there, and this is written later.
const MAP_DIR = "/texmf-joined-map";
const BASE_MAP = "/texlive/texmf-dist/texmf-var/fonts/map/pdftex/updmap/pdftex.map";
const EXTRA_MAP = `${EXTRA_TREE}/fonts/map/typetotex/extra.map`;

/** Add the extras' font maps to TeX Live's pdftex.map, as updmap would. */
function joinFontMaps(Module: any) {
  const { FS } = Module;
  if (!FS.analyzePath(EXTRA_MAP).exists || !FS.analyzePath(BASE_MAP).exists) return;
  const joined = FS.readFile(BASE_MAP, { encoding: "utf8" }) + "\n" + FS.readFile(EXTRA_MAP, { encoding: "utf8" });
  FS.mkdirTree(MAP_DIR);
  FS.writeFile(`${MAP_DIR}/pdftex.map`, joined);
}

/** Unpack scripts/fetch-busytex.mjs's pack: header length, JSON [path, size] list, then the bytes. */
function unpack(Module: any, pack: ArrayBuffer, root: string) {
  const { FS, PATH } = Module;
  const view = new DataView(pack);
  const headerLength = view.getUint32(0, true);
  const header: Array<[string, number]> = JSON.parse(new TextDecoder().decode(new Uint8Array(pack, 4, headerLength)));
  let at = 4 + headerLength;
  const made = new Set<string>();
  const mkdirp = (dir: string) => {
    if (made.has(dir) || dir === "/") return;
    mkdirp(PATH.dirname(dir));
    if (!FS.analyzePath(dir).exists) FS.mkdir(dir);
    made.add(dir);
  };
  for (const [path, size] of header) {
    const abs = `${root}/${path}`;
    mkdirp(PATH.dirname(abs));
    FS.writeFile(abs, new Uint8Array(pack, at, size));
    at += size;
  }
}

const FMT: Record<Engine, string> = {
  pdflatex: "/texlive/texmf-dist/texmf-var/web2c/pdftex/pdflatex.fmt",
  xelatex: "/texlive/texmf-dist/texmf-var/web2c/xetex/xelatex.fmt",
  lualatex: "/texlive/texmf-dist/texmf-var/web2c/luahbtex/luahblatex.fmt",
};
const PROGRAM: Record<Engine, string> = { pdflatex: "pdflatex", xelatex: "xelatex", lualatex: "luahblatex" };

/** Signs in the log that another pass would change the output. */
const RERUN = /Rerun to get|Please rerun|Label\(s\) may have changed|rerunfilecheck Warning|Please \(re\)run/;
const MAX_PASSES = 5;
const LISTS = ["toc", "lof", "lot", "out", "nav", "snm"];
/** The lines of an .aux file that BibTeX reads. */
const cited = (aux: string) => (aux.match(/^\\(?:citation|bibdata|bibstyle)\{.*$/gm) ?? []).join("\n");

// ---- Live builds: the preamble from a snapshot ------------------------------
//
// Loading the packages takes most of a short document's time, and the preamble rarely
// changes while typing. So TeX's state after it is dumped once, as a format, and live builds
// start from that. pdfTeX only: XeTeX can't dump the fonts it has loaded.

const LIVE_DIR = "/live";
/** The preamble the snapshot was made from (with the files it may read), or that has none. */
let snapshot: { key: string; ok: boolean; proven: boolean } | null = null;

/** Where a source's preamble ends, or -1. */
function preambleEnd(source: string): number {
  const m = /^(?:[^%\n\\]|\\(?!begin\s*\{document\})[\s\S])*\\begin\s*\{document\}/m.exec(source);
  return m ? m.index + m[0].lastIndexOf("\\begin") : -1;
}

/** Everything the preamble depends on: its text, and the project's packages and the files it inputs. */
function preambleKey(FS: any, preamble: string, main: string): string {
  const parts = [main, preamble];
  const add = (path: string) => {
    if (FS.analyzePath(path).exists && FS.isFile(FS.stat(path).mode)) parts.push(path, FS.readFile(path, { encoding: "utf8" }));
  };
  const walk = (dir: string) => {
    for (const name of FS.readdir(dir) as string[]) {
      if (name === "." || name === "..") continue;
      const abs = `${dir}/${name}`;
      if (FS.isDir(FS.stat(abs).mode)) walk(abs);
      else if (/\.(sty|cls|clo|cfg|def|ldf|fd)$/.test(name)) add(abs);
    }
  };
  walk(PROJECT);
  for (const m of preamble.matchAll(/\\(?:input|include|InputIfFileExists)\s*\{?\s*([^\s{}]+)/g)) for (const ext of ["", ".tex"]) add(`${PROJECT}/${m[1]}${ext}`);
  return parts.join("\u0000");
}

function compile(Module: any, job: CompileJob): CompileResult {
  const { FS, PATH } = Module;
  const started = performance.now();

  // A fresh in-memory project folder for every build.
  if (!job.keep) {
    FS.chdir("/");
    if (FS.analyzePath(PROJECT).exists) {
      const node = FS.analyzePath(PROJECT).object;
      if (node.mount?.mountpoint === PROJECT) FS.unmount(PROJECT);
    } else FS.mkdir(PROJECT);
    FS.mount(FS.filesystems.MEMFS, {}, PROJECT);
  }
  const made = new Set<string>([PROJECT]);
  const mkdirp = (dir: string) => {
    if (made.has(dir) || dir === "/" || dir === "") return;
    mkdirp(PATH.dirname(dir));
    if (!FS.analyzePath(dir).exists) FS.mkdir(dir);
    made.add(dir);
  };
  for (const dir of job.dirs) mkdirp(PATH.join(PROJECT, dir));
  for (const f of [...job.files, ...job.carry]) {
    const abs = PATH.join(PROJECT, f.path);
    mkdirp(PATH.dirname(abs));
    FS.writeFile(abs, f.contents);
  }
  FS.chdir(PROJECT);

  const { engine, stem } = job;
  const xdv = engine === "xelatex";
  const tex = [
    PROGRAM[engine],
    "--no-shell-escape",
    "--interaction=nonstopmode",
    "--file-line-error",
    "--synctex=1",
    "--fmt",
    FMT[engine],
    ...(xdv ? ["--no-pdf"] : ["--output-format=pdf"]),
    ...(engine === "lualatex" ? ["--nosocket"] : []),
    `--jobname=${stem}`,
    job.entry,
  ];

  const memHeader = Uint8Array.from(Module.HEAPU8.slice(0, 2 ** 26));
  let console_ = "";
  const run = (args: string[]) => {
    const t = performance.now();
    // callMain changes the array it's given, so pass a copy.
    // Each start takes some of the engine's stack and never gives it back, which would
    // crash it after about a hundred runs: put the stack back where it was.
    const stack = Module.asm?.stackSave?.();
    const r = Module.callMainWithRedirects([...args], false);
    if (stack !== undefined) Module.asm.stackRestore(stack);
    const ms = Math.round(performance.now() - t);
    // BusyTeX's trick for running main() again: restore the start of memory.
    Module.HEAPU8.fill(0);
    Module.HEAPU8.set(memHeader);
    console_ += `$ ${args.join(" ")}  (${ms} ms)\n${r.stdout}${r.stderr}\n`;
    return r.exit_code as number;
  };
  const read = (p: string) => (FS.analyzePath(p).exists ? FS.readFile(p, { encoding: "utf8" }) : "");
  const bytes = (p: string): Uint8Array | null => (FS.analyzePath(p).exists ? FS.readFile(p) : null);
  const logOf = () => read(`${stem}.log`);

  // A kept project still has the last run's output, which must not pass for this one's.
  if (job.keep) for (const ext of ["pdf", "xdv", "log", "synctex.gz"]) if (FS.analyzePath(`${stem}.${ext}`).exists) FS.unlink(`${stem}.${ext}`);

  const live = job.mode === "live";
  /** What a document reads back from its last run, besides the .aux: contents lists, bookmarks. */
  const lists = () => LISTS.map((ext) => read(`${stem}.${ext}`)).join("\u0000");
  const listsBefore = live ? lists() : "";
  const citedBefore = live ? cited(read(`${stem}.aux`)) : "";

  let exit: number;
  const source = live && engine === "pdflatex" ? read(job.entry) : "";
  const start = source ? preambleEnd(source) : -1;
  if (start > 0) {
    const preamble = source.slice(0, start);
    const key = preambleKey(FS, preamble, job.entry);
    if (snapshot?.key !== key) {
      if (!FS.analyzePath(LIVE_DIR).exists) FS.mkdir(LIVE_DIR);
      const dumped = `${stem}.fmt`;
      FS.writeFile(job.entry, `${preamble}\\dump\n`);
      const failed = run([PROGRAM[engine], "--ini", "--no-shell-escape", "--interaction=nonstopmode", "--file-line-error", `--jobname=${stem}`, `&${FMT[engine].replace(/\.fmt$/, "")}`, job.entry]);
      const ok = failed === 0 && FS.analyzePath(dumped).exists;
      if (ok) FS.writeFile(`${LIVE_DIR}/preamble.fmt`, FS.readFile(dumped));
      if (FS.analyzePath(dumped).exists) FS.unlink(dumped);
      snapshot = { key, ok, proven: false };
    }
    if (snapshot!.ok) {
      // The preamble's lines are left empty, so every line keeps its number.
      FS.writeFile(job.entry, preamble.replace(/[^\n]+/g, "") + source.slice(start));
      exit = run(tex.map((a) => (a === FMT[engine] ? `${LIVE_DIR}/preamble.fmt` : a)));
      FS.writeFile(job.entry, source);
      // Some packages don't survive being dumped. If the first run fails, see whether that's why.
      if (exit !== 0 && !snapshot!.proven) {
        exit = run(tex);
        if (exit === 0) snapshot!.ok = false;
      } else snapshot!.proven = true;
    } else {
      FS.writeFile(job.entry, source);
      exit = run(tex);
    }
  } else exit = run(tex);
  let passes = 1;
  let rerun = false;
  if (job.mode === "full" && exit === 0) {
    const aux = read(`${stem}.aux`);
    if (/\\bibdata\{/.test(aux)) {
      run(["bibtex8", "--8bit", `${stem}.aux`]);
      exit = run(tex);
      passes++;
    }
    while (exit === 0 && passes < MAX_PASSES && (passes < 2 || RERUN.test(logOf()))) {
      exit = run(tex);
      passes++;
    }
  }
  if (live) {
    const now = cited(read(`${stem}.aux`));
    if (exit === 0 && now !== citedBefore && now.includes("\\bibdata{")) {
      const old = read(`${stem}.bbl`);
      run(["bibtex8", "--8bit", `${stem}.aux`]);
      // A half-typed key can leave an empty list, which LaTeX calls an error: keep the last one.
      if (!/\\bibitem|\\entry\{/.test(read(`${stem}.bbl`))) FS.writeFile(`${stem}.bbl`, old);
      if (read(`${stem}.bbl`) !== old) rerun = true;
    }
    rerun ||= RERUN.test(logOf()) || lists() !== listsBefore;
  }
  if (xdv && FS.analyzePath(`${stem}.xdv`).exists) {
    run(["xdvipdfmx", "-o", `${stem}.pdf`, `${stem}.xdv`]);
  }

  // Every .aux file (one per \include) lets the next Fast build keep references.
  const carry: CompileResult["carry"] = [];
  const walk = (dir: string) => {
    for (const name of FS.readdir(dir)) {
      if (name === "." || name === "..") continue;
      const abs = PATH.join(dir, name);
      if (FS.isDir(FS.stat(abs).mode)) walk(abs);
      else if (name.endsWith(".aux") || name === `${stem}.bbl` || ((live || exit === 0) && LISTS.some((ext) => name === `${stem}.${ext}`))) carry.push({ path: abs.slice(PROJECT.length + 1), contents: FS.readFile(abs) });
    }
  };
  walk(PROJECT);

  return {
    exitCode: exit,
    pdf: bytes(`${stem}.pdf`),
    synctex: bytes(`${stem}.synctex.gz`),
    log: logOf() || console_,
    console: console_,
    carry,
    projectDir: PROJECT,
    rerun,
    durationMs: Math.round(performance.now() - started),
  };
}

self.onmessage = async (e: MessageEvent<{ type: "init" } | { type: "compile"; id: number; job: CompileJob }>) => {
  const msg = e.data;
  try {
    const Module = await load();
    if (msg.type === "init") return post({ type: "ready" });
    const result = compile(Module, msg.job);
    const transfer: Transferable[] = [];
    if (result.pdf) transfer.push(result.pdf.buffer as ArrayBuffer);
    if (result.synctex) transfer.push(result.synctex.buffer as ArrayBuffer);
    post({ type: "result", id: msg.id, result }, transfer);
  } catch (err) {
    post({ type: "error", id: msg.type === "compile" ? msg.id : 0, message: err instanceof Error ? `${err.message}\n${err.stack ?? ""}` : String(err) });
  }
};
