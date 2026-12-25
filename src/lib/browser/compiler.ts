// Builds a project with the TeX worker and writes the results to the
// project's hidden .typetotex folder, as the desktop app does.
import type { BuildOutcome, Diagnostic, Engine } from "../api";
import { explainStructure } from "./structure";
import { figureNotes, foldClassWarnings } from "./figures";
import { hints, locate, localize, parseLog } from "./diagnostics";
import type { Workspace } from "./fs";
import type { CompileJob, CompileResult, JobFile, WorkerReply } from "./tex/protocol";

export const OUT_DIR = ".typetotex";
type Mode = BuildOutcome["mode"];

/** Read a `% !TeX program = xelatex` comment from the top of the document. */
export function engineFromMagicComment(source: string): Engine | null {
  for (const line of source.split(/\r?\n/).slice(0, 30)) {
    const l = line.trim().toLowerCase();
    if (!l.startsWith("%")) {
      if (!l) continue;
      break;
    }
    const rest = l.replace(/^%+/, "").trim();
    if (!rest.startsWith("!tex")) continue;
    const m = /^(?:ts-program|program)\s*=\s*(\S+)/.exec(rest.slice(4).trim());
    if (m && (m[1] === "pdflatex" || m[1] === "xelatex" || m[1] === "lualatex")) return m[1];
  }
  return null;
}

/** A document that typesets `part` alone with the preamble of `mainSource`. */
export function partDocument(mainSource: string, part: string): string | null {
  const at = mainSource.indexOf("\\begin{document}");
  if (at < 0) return null;
  return `${mainSource.slice(0, at)}\\begin{document}\n\\input{${part.replace(/\.tex$/, "")}}\n\\end{document}\n`;
}

const stemOf = (file: string) => file.slice(file.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "");

/** Name of the generated wrapper for "current file only" builds. */
const PART_ENTRY = ".typetotex-part.tex";

/** What a trial run that never ends is reported as. */
export const ENDLESS = "TeX never finished. Something here makes it go round in circles.";

export class Compiler {
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  /** Runs waiting for the worker, in order; it does the first. */
  private pending = new Map<number, { resolve: (r: CompileResult) => void; reject: (e: unknown) => void; limit: number | null }>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** How long each project's last whole build took, in ms. */
  private took = new Map<string, number>();
  private nextId = 1;
  private cancelled = false;
  /** .aux/.bbl files from the last build of each job, per project. */
  private carry = new Map<string, Map<string, JobFile[]>>();
  /** SyncTeX data from recent builds, by PDF path, so jumps don't reread the disk. */
  readonly synctex = new Map<string, { root: string; bytes: Uint8Array; projectDir: string }>();

  private start(): Promise<void> {
    if (this.ready) return this.ready;
    const worker = new Worker(new URL("./tex/worker.ts", import.meta.url), { name: "tex" });
    this.worker = worker;
    this.ready = new Promise<void>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<WorkerReply>) => {
        const msg = e.data;
        if (msg.type === "ready") return resolve();
        const p = this.pending.get(msg.id);
        if (msg.type === "error" && !p) return reject(msg.message);
        if (!p) return;
        this.pending.delete(msg.id);
        this.watch();
        if (msg.type === "result") p.resolve(msg.result);
        else p.reject(msg.message);
      };
      worker.onerror = (e) => reject(e.message || "The TeX engine couldn't start");
    });
    worker.postMessage({ type: "init" });
    return this.ready;
  }

  /** Load the engine ahead of the first build. */
  warmUp() {
    this.start().catch(() => (this.ready = null));
  }

  cancel() {
    if (!this.worker || !this.pending.size) return;
    this.cancelled = true;
    this.halt();
  }

  private halt() {
    clearTimeout(this.timer);
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    for (const [, p] of this.pending) p.reject("cancelled");
    this.pending.clear();
  }

  /** Stop the run the worker is on when it goes over its limit: some mistakes make TeX loop forever. */
  private watch() {
    clearTimeout(this.timer);
    const first = this.pending.entries().next().value;
    if (!first || first[1].limit === null) return;
    const [id, { reject, limit }] = first;
    this.timer = setTimeout(() => {
      this.pending.delete(id);
      reject(ENDLESS);
      this.halt();
    }, limit!);
  }

  /** The limit for a trial run: well over what the document usually takes. */
  private limit(root: string): number {
    const took = this.took.get(root);
    return took === undefined ? 60_000 : Math.max(15_000, took * 4);
  }

  private async run(job: CompileJob, transfer: Transferable[], limit: number | null = null): Promise<CompileResult> {
    await this.start();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, limit });
      if (this.pending.size === 1) this.watch();
      this.worker!.postMessage({ type: "compile", id, job }, transfer);
    });
  }

  forget(root: string) {
    this.carry.delete(root);
  }

  /**
   * Typeset once with some files replaced in memory, to see whether a proposed
   * change compiles. Nothing is written to the project and the references kept
   * between builds are left as they were. Returns the problems TeX reported.
   */
  async check(ws: Workspace, root: string, mainFile: string, chosen: Engine | null, changed: Record<string, string | Uint8Array>): Promise<Diagnostic[]> {
    // Handed over to the worker, so a copy: the caller may still need its bytes.
    const overrides = Object.fromEntries(Object.entries(changed).map(([p, c]) => [p, typeof c === "string" ? c : c.slice()]));
    const given = overrides[mainFile];
    const source = typeof given === "string" ? given : await ws.read(mainFile);
    const asked = chosen ?? engineFromMagicComment(source) ?? "pdflatex";
    const engine: Engine = asked === "lualatex" ? "xelatex" : asked;
    const stem = stemOf(mainFile);
    const carried = this.carry.get(root)?.get(stem) ?? (await loadCarry(ws, stem));
    const { files: handles, dirs } = await ws.files();
    const files: JobFile[] = await Promise.all(
      handles.map(async ({ path, handle }) =>
        path in overrides ? { path, contents: overrides[path] } : { path, contents: new Uint8Array(await (await handle.getFile()).arrayBuffer()) },
      ),
    );
    const known = new Set(handles.map((h) => h.path));
    // Files the change would create.
    for (const [path, contents] of Object.entries(overrides)) {
      if (known.has(path)) continue;
      known.add(path);
      files.push({ path, contents });
      const folders = path.split("/").slice(0, -1);
      folders.forEach((_, i) => {
        const dir = folders.slice(0, i + 1).join("/");
        if (!dirs.includes(dir)) dirs.push(dir);
      });
    }
    const transfer = files.flatMap((f) => (typeof f.contents === "string" ? [] : [f.contents.buffer as ArrayBuffer]));
    let result: CompileResult;
    try {
      result = await this.run({ engine, mode: "fast", stem, entry: mainFile, files, dirs, carry: carried.map((f) => ({ ...f })) }, transfer, this.limit(root));
    } catch (e) {
      if (e === ENDLESS) return [{ severity: "error", file: null, line: null, message: ENDLESS }];
      throw e;
    }
    const found = await placeErrors(localize(parseLog(result.log), result.projectDir, known), handles, mainFile, overrides);
    return [...hints(found), ...found];
  }

  /**
   * Typeset `document` once in place of the main one, such as a single table with the
   * project's preamble. Nothing is written, and references come from the last build.
   */
  async typeset(ws: Workspace, root: string, mainFile: string, chosen: Engine | null, document: string): Promise<{ pdf: Uint8Array | null; log: string }> {
    const asked = chosen ?? engineFromMagicComment(document) ?? "pdflatex";
    const main = stemOf(mainFile);
    const stem = `${main}-part`;
    const carried = this.carry.get(root)?.get(main) ?? (await loadCarry(ws, main));
    const { files: handles, dirs } = await ws.files();
    const files: JobFile[] = await Promise.all(
      handles.map(async ({ path, handle }) => ({ path, contents: new Uint8Array(await (await handle.getFile()).arrayBuffer()) })),
    );
    const transfer = files.map((f) => (f.contents as Uint8Array).buffer as ArrayBuffer);
    files.push({ path: PART_ENTRY, contents: document });
    const carry = carried.map((f) => ({ ...f, path: f.path === `${main}.aux` ? `${stem}.aux` : f.path }));
    const { pdf, log } = await this.run({ engine: asked === "lualatex" ? "xelatex" : asked, mode: "fast", stem, entry: PART_ENTRY, files, dirs, carry }, transfer, this.limit(root));
    return { pdf, log };
  }

  async build(ws: Workspace, root: string, mainFile: string, chosen: Engine | null, requested: Mode, file: string | null): Promise<BuildOutcome> {
    const started = performance.now();
    this.cancelled = false;
    const source = await ws.read(mainFile).catch(() => {
      throw `${mainFile} wasn't found`;
    });
    const asked = chosen ?? engineFromMagicComment(source) ?? "pdflatex";
    const notes: Diagnostic[] = [];
    // LuaLaTeX crashes in this BusyTeX build; XeLaTeX handles the same fontspec/Unicode documents.
    let engine: Engine = asked;
    if (asked === "lualatex") {
      engine = "xelatex";
      notes.push({ severity: "warning", file: null, line: null, message: "LuaLaTeX isn't available in the browser yet, so this was built with XeLaTeX." });
    }

    const mainStem = stemOf(mainFile);
    let mode: Mode = requested;
    let stem = mainStem;
    let entry = mainFile;
    const extra: JobFile[] = [];
    const carried = this.carry.get(root) ?? new Map<string, JobFile[]>();
    this.carry.set(root, carried);
    // Every build starts from the last one's .aux/.bbl files, as TeX would find
    // them on disk: references survive an error, and Fast builds keep them.
    const previous = async (s: string) => carried.get(s) ?? (await loadCarry(ws, s));
    let carry: JobFile[] = await previous(stem);

    if (mode === "part") {
      const doc = file && file !== mainFile ? partDocument(source, file) : null;
      if (doc) {
        stem = `${mainStem}-part`;
        entry = PART_ENTRY;
        extra.push({ path: PART_ENTRY, contents: doc });
        // Start from the full build's references, citations and page numbers.
        carry = (await previous(mainStem)).map((f) => (f.path === `${mainStem}.aux` ? { ...f, path: `${stem}.aux` } : f));
      } else mode = "fast";
    }
    if (mode === "draft") {
      entry = `\\PassOptionsToPackage{draft}{graphicx}\\input{${mainFile}}`;
    }

    // Every project file goes into the engine's memory, as bytes.
    const { files: handles, dirs } = await ws.files();
    const files: JobFile[] = await Promise.all(
      handles.map(async ({ path, handle }) => ({ path, contents: new Uint8Array(await (await handle.getFile()).arrayBuffer()) })),
    );
    files.push(...extra);
    const transfer = files.flatMap((f) => (typeof f.contents === "string" ? [] : [f.contents.buffer as ArrayBuffer]));

    let result: CompileResult;
    try {
      result = await this.run({ engine, mode, stem, entry, files, dirs, carry: carry.map((f) => ({ ...f })) }, transfer);
    } catch (e) {
      if (this.cancelled || e === "cancelled") {
        return { ok: false, engine, pdf: null, diagnostics: [], log: "", durationMs: Math.round(performance.now() - started), cancelled: true, mode, part: mode === "part" ? file : null };
      }
      throw typeof e === "string" ? `The TeX engine stopped: ${e.split("\n")[0]}` : e;
    }

    carried.set(stem, result.carry);
    this.took.set(root, performance.now() - started);
    // Only speeds up the next visit, so a file Chrome won't write must not fail the build.
    await saveCarry(ws, stem, result.carry).catch(() => {});
    const pdfPath = `${OUT_DIR}/${stem}.pdf`;
    await ws.write(`${OUT_DIR}/${stem}.log`, result.log);
    if (result.pdf) await ws.write(pdfPath, result.pdf);
    if (result.synctex) {
      await ws.write(`${OUT_DIR}/${stem}.synctex.gz`, result.synctex);
      this.synctex.set(`${root}\n${pdfPath}`, { root, bytes: result.synctex, projectDir: result.projectDir });
    }

    const known = new Set(handles.map((h) => h.path));
    const found = await placeErrors(localize(parseLog(result.log), result.projectDir, known), handles, mainFile);
    const diagnostics = [...hints(found), ...found, ...notes];
    const hasErrors = diagnostics.some((d) => d.severity === "error");
    const pdfExists = result.pdf !== null || (await ws.exists(pdfPath)) === "file";
    return {
      ok: !hasErrors && result.pdf !== null && result.exitCode === 0,
      engine: asked === "lualatex" ? "xelatex" : engine,
      pdf: pdfExists ? pdfPath : null,
      diagnostics,
      log: result.log,
      durationMs: Math.round(performance.now() - started),
      cancelled: false,
      mode,
      part: mode === "part" ? file : null,
    };
  }
}

/** Find the line of errors TeX reported without one, by looking in the .tex sources. Only reads them when needed. */
async function placeErrors(found: Diagnostic[], handles: Array<{ path: string; handle: FileSystemFileHandle }>, mainFile: string, overrides: Record<string, string | Uint8Array> = {}): Promise<Diagnostic[]> {
  const sources: Record<string, string> = {};
  for (const { path, handle } of handles) {
    if (!path.endsWith(".tex")) continue;
    const given = overrides[path];
    sources[path] = typeof given === "string" ? given : await (await handle.getFile()).text();
  }
  // TeX notices some mistakes far from where they are: trace them back. Then note figures
  // that screen-reader users would get no description of.
  const notes = figureNotes(sources, mainFile);
  return [...foldClassWarnings(traceErrors(found, sources), notes, sources), ...notes];
}

/** Errors put where the mistake is, from the text of the .tex files. */
export const traceErrors = (found: Diagnostic[], sources: Record<string, string>) => explainStructure(locate(found, sources), sources);

/**
 * Where a job's .aux/.bbl files are kept between visits. (Not ".typetotex/aux":
 * Chrome refuses Windows device names such as AUX, CON or NUL in real folders.)
 */
export const carryDir = (stem: string) => `${OUT_DIR}/state/${stem}`;

async function saveCarry(ws: Workspace, stem: string, files: JobFile[]) {
  const dir = carryDir(stem);
  if (await ws.exists(dir)) await ws.delete(dir);
  for (const f of files) await ws.write(`${dir}/${f.path}`, f.contents);
}

async function loadCarry(ws: Workspace, stem: string): Promise<JobFile[]> {
  return readCarry(ws, stem).catch(() => []);
}

async function readCarry(ws: Workspace, stem: string): Promise<JobFile[]> {
  const dir = carryDir(stem);
  if ((await ws.exists(dir)) !== "dir") return [];
  const out: JobFile[] = [];
  const walk = async (handle: FileSystemDirectoryHandle, prefix: string) => {
    for await (const [name, h] of handle.entries()) {
      const path = prefix ? `${prefix}/${name}` : name;
      if (h.kind === "directory") await walk(h, path);
      else out.push({ path, contents: new Uint8Array(await (await h.getFile()).arrayBuffer()) });
    }
  };
  await walk(await ws.dir(dir), "");
  return out;
}
