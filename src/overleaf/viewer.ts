// The TypeToTeX panel shown on top of an Overleaf project. The content script
// (extension/overleaf.js) downloads the project as a .zip from Overleaf with
// the person's own session and hands it over; this page compiles it with the
// same TeX worker as the editor and shows the PDF.
import "./viewer.css";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { Diagnostic, Engine } from "../lib/api";
import { hints, localize, parseLog } from "../lib/browser/diagnostics";
import type { CompileJob, CompileResult, JobFile, WorkerReply } from "../lib/browser/tex/protocol";
import { guessEngine, mainCandidates } from "../lib/overleaf/project";
import { unzip } from "../lib/overleaf/zip";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

// ---- Talking to the Overleaf page --------------------------------------------

/** Overleaf's own site and its regional mirrors (cn., de., …). */
const OVERLEAF = /^https:\/\/([a-z0-9-]+\.)*overleaf\.com$/;
const parentOrigin = location.ancestorOrigins?.[0] ?? "";

function tell(msg: Record<string, unknown>) {
  if (OVERLEAF.test(parentOrigin)) window.parent.postMessage({ source: "typetotex-viewer", ...msg }, parentOrigin);
}

window.addEventListener("message", (e) => {
  if (e.source !== window.parent || !OVERLEAF.test(e.origin)) return;
  const msg = e.data;
  if (msg?.source !== "typetotex-overleaf") return;
  if (msg.type === "zip") void build(msg.projectId, msg.name, msg.data);
  if (msg.type === "zip-error") fail(msg.message);
  if (msg.type === "release") release();
});

/** The panel was closed: let go of the project and the PDF. */
function release() {
  generation++;
  project = null;
  carried.clear();
  void docTask?.destroy();
  docTask = null;
  doc = null;
  drawn = new Set();
  pageObserver?.disconnect();
  if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  pdfUrl = null;
  downloadButton.disabled = true;
  problemsEl.replaceChildren();
  pagesEl.replaceChildren(Object.assign(document.createElement("p"), { className: "empty", textContent: "Downloading the project from Overleaf…" }));
  mainSelect.replaceChildren();
  status("Waiting for the project…");
  recompileButton.disabled = false;
}

// ---- The panel ---------------------------------------------------------------

const logo = `<svg viewBox="0 0 256 256" aria-hidden="true"><rect width="256" height="256" rx="56" fill="#450A0A"/><g stroke-linecap="round"><path d="M84 156H172" stroke="#F87171" stroke-width="20"/><path d="M128 120V192" stroke="#450A0A" stroke-width="44" stroke-linecap="butt"/><path d="M128 96V204" stroke="#FFF7ED" stroke-width="28"/><path d="M60 86H196" stroke="#450A0A" stroke-width="44"/><path d="M60 86H196" stroke="#FCA5A5" stroke-width="28"/></g></svg>`;

document.body.innerHTML = `
  <div class="bar">
    <span class="brand">${logo} TypeToTeX</span>
    <label>Main <select id="main"></select></label>
    <label>Engine <select id="engine">
      <option value="pdflatex">pdfLaTeX</option>
      <option value="xelatex">XeLaTeX</option>
      <option value="lualatex">LuaLaTeX</option>
    </select></label>
    <button id="recompile" class="primary">Recompile</button>
    <button id="download" disabled>Download PDF</button>
    <span class="spacer"></span>
    <button id="close" title="Back to Overleaf's PDF">Close</button>
  </div>
  <div id="status" class="status">Waiting for the project…</div>
  <div id="problems" class="problems"></div>
  <div id="pages" class="pages"><p class="empty">Downloading the project from Overleaf…</p></div>`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const mainSelect = $<HTMLSelectElement>("main");
const engineSelect = $<HTMLSelectElement>("engine");
const recompileButton = $<HTMLButtonElement>("recompile");
const downloadButton = $<HTMLButtonElement>("download");
const statusEl = $("status");
const problemsEl = $("problems");
const pagesEl = $("pages");

recompileButton.onclick = () => {
  status("Downloading the project from Overleaf…");
  recompileButton.disabled = true;
  tell({ type: "need-zip" });
};
$("close").onclick = () => tell({ type: "close" });
mainSelect.onchange = engineSelect.onchange = () => {
  if (!project) return;
  void remember(project.id, { main: mainSelect.value, engine: engineSelect.value as Engine });
  void compile();
};

function status(text: string, error = false) {
  statusEl.textContent = text;
  statusEl.title = text;
  statusEl.classList.toggle("error", error);
}

function fail(message: string) {
  status(message, true);
  recompileButton.disabled = false;
  tell({ type: "status", state: "error" });
}

// ---- Per-project choices -------------------------------------------------------

interface Choice {
  main?: string;
  engine?: Engine;
}
const storage = (globalThis as any).chrome?.storage?.local;

async function recall(id: string): Promise<Choice> {
  const key = `overleaf:${id}`;
  return storage ? ((await storage.get(key))[key] ?? {}) : {};
}

async function remember(id: string, choice: Choice) {
  if (storage) await storage.set({ [`overleaf:${id}`]: choice });
}

// ---- Building ------------------------------------------------------------------

let project: { id: string; name: string; files: JobFile[]; dirs: string[]; texts: Map<string, string> } | null = null;
/** .aux/.bbl files from the last build of each main file, so references survive. */
const carried = new Map<string, JobFile[]>();
let pdfUrl: string | null = null;
/** Bumped when the panel lets go of the project, so a build still running is dropped. */
let generation = 0;

async function build(id: string, name: string, data: ArrayBuffer) {
  const mine = generation;
  try {
    status("Unpacking…");
    const entries = await unzip(data);
    if (mine !== generation) return;
    const decoder = new TextDecoder();
    const texts = new Map<string, string>();
    const dirs = new Set<string>();
    for (const e of entries) {
      if (e.path.endsWith(".tex")) texts.set(e.path, decoder.decode(e.bytes));
      for (let i = e.path.indexOf("/"); i > 0; i = e.path.indexOf("/", i + 1)) dirs.add(e.path.slice(0, i));
    }
    project = { id, name, files: entries.map((e) => ({ path: e.path, contents: e.bytes })), dirs: [...dirs], texts };

    const candidates = mainCandidates(texts);
    if (!candidates.length) return fail("No .tex file in this project has a \\documentclass line.");
    const saved = await recall(id);
    const main = saved.main && candidates.includes(saved.main) ? saved.main : candidates[0];
    mainSelect.replaceChildren(...candidates.map((p) => new Option(p, p, false, p === main)));
    engineSelect.value = saved.engine ?? guessEngine(texts.get(main) ?? "");
    await compile();
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  }
}

async function compile() {
  if (!project) return;
  const main = mainSelect.value;
  const asked = engineSelect.value as Engine;
  // LuaLaTeX crashes in this BusyTeX build; XeLaTeX handles the same fontspec/Unicode documents.
  const engine: Engine = asked === "lualatex" ? "xelatex" : asked;
  const stem = main.slice(main.lastIndexOf("/") + 1).replace(/\.tex$/, "");
  recompileButton.disabled = true;
  tell({ type: "status", state: "compiling" });
  status(`Compiling ${main} with ${engine === "xelatex" ? "XeLaTeX" : "pdfLaTeX"}…`);
  const started = performance.now();
  const mine = generation;

  // The worker takes the file bytes, so send copies and keep the originals for the next build.
  const files = project.files.map((f) => ({ path: f.path, contents: (f.contents as Uint8Array).slice() }));
  const carry = (carried.get(main) ?? []).map((f) => ({ path: f.path, contents: (f.contents as Uint8Array).slice() }));
  let result: CompileResult;
  try {
    result = await run(
      { engine, mode: "full", stem, entry: main, files, dirs: project.dirs, carry },
      [...files, ...carry].map((f) => f.contents.buffer as ArrayBuffer),
    );
  } catch (e) {
    return fail(`The TeX engine stopped: ${String(e).split("\n")[0]}`);
  }
  if (mine !== generation) return; // closed while it ran
  carried.set(main, result.carry);

  const known = new Set(project.files.map((f) => f.path));
  const found = localize(parseLog(result.log), result.projectDir, known);
  const notes: Diagnostic[] = asked === "lualatex" ? [{ severity: "warning", file: null, line: null, message: "LuaLaTeX isn't available in the browser yet, so this was built with XeLaTeX." }] : [];
  showProblems([...hints(found), ...found, ...notes]);
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  const errors = found.filter((d) => d.severity === "error").length;
  recompileButton.disabled = false;

  if (result.pdf) {
    await showPdf(result.pdf, `${stem}.pdf`);
    status(errors ? `Compiled in ${seconds} s, with ${errors} error${errors > 1 ? "s" : ""}` : `Compiled in ${seconds} s`, errors > 0);
    tell({ type: "status", state: errors ? "error" : "done" });
  } else {
    fail(`No PDF: TeX stopped after ${seconds} s${errors ? ` with ${errors} error${errors > 1 ? "s" : ""}` : ""}. The errors are listed above.`);
    if (!errors) pagesEl.replaceChildren(Object.assign(document.createElement("pre"), { className: "log", textContent: result.log.slice(-6000) }));
  }
}

function showProblems(list: Diagnostic[]) {
  const order = { error: 0, warning: 1, info: 2 };
  const shown = list.filter((d) => d.severity !== "info").sort((a, b) => order[a.severity] - order[b.severity]).slice(0, 200);
  problemsEl.replaceChildren(
    ...shown.map((d) => {
      const row = document.createElement("div");
      row.className = `problem ${d.severity}`;
      const where = d.file ? `${d.file}${d.line ? `:${d.line}` : ""}` : "";
      row.innerHTML = `<span class="kind"></span> <span class="where"></span><span class="msg"></span>`;
      row.querySelector(".kind")!.textContent = d.severity === "error" ? "Error" : "Warning";
      row.querySelector(".where")!.textContent = where;
      row.querySelector(".msg")!.textContent = d.message;
      return row;
    }),
  );
}

// ---- The TeX worker ------------------------------------------------------------

let worker: Worker | null = null;
let ready: Promise<void> | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (r: CompileResult) => void; reject: (e: unknown) => void }>();

function start(): Promise<void> {
  if (ready) return ready;
  const w = new Worker(new URL("../lib/browser/tex/worker.ts", import.meta.url), { name: "tex" });
  worker = w;
  ready = new Promise<void>((resolve, reject) => {
    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      const msg = e.data;
      if (msg.type === "ready") return resolve();
      const p = pending.get(msg.id);
      if (msg.type === "error" && !p) return reject(msg.message);
      if (!p) return;
      pending.delete(msg.id);
      if (msg.type === "result") p.resolve(msg.result);
      else p.reject(msg.message);
    };
    w.onerror = (e) => reject(e.message || "The TeX engine couldn't start");
  });
  w.postMessage({ type: "init" });
  ready.catch(() => (ready = null));
  return ready;
}

async function run(job: CompileJob, transfer: Transferable[]): Promise<CompileResult> {
  await start();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker!.postMessage({ type: "compile", id, job }, transfer);
  });
}

// ---- The PDF -------------------------------------------------------------------

let doc: PDFDocumentProxy | null = null;
let docTask: ReturnType<typeof pdfjs.getDocument> | null = null;
let drawn = new Set<number>();
let pageObserver: IntersectionObserver | null = null;

async function showPdf(bytes: Uint8Array, fileName: string) {
  if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  pdfUrl = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  downloadButton.disabled = false;
  downloadButton.onclick = () => Object.assign(document.createElement("a"), { href: pdfUrl!, download: fileName }).click();

  // Keep the reading position across recompiles.
  const keep = pagesEl.scrollHeight ? pagesEl.scrollTop / pagesEl.scrollHeight : 0;
  const task = pdfjs.getDocument({ data: bytes.slice() });
  const next = await task.promise;
  const oldTask = docTask;
  docTask = task;
  doc = next;
  drawn = new Set();
  pageObserver?.disconnect();
  pageObserver = new IntersectionObserver((seen) => seen.forEach((s) => s.isIntersecting && void draw(Number((s.target as HTMLElement).dataset.page))), { root: pagesEl, rootMargin: "800px 0px" });

  const width = Math.min(pagesEl.clientWidth - 32, 1400);
  const boxes: HTMLElement[] = [];
  for (let i = 1; i <= next.numPages; i++) {
    const page = await next.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    const box = document.createElement("div");
    box.className = "page";
    box.dataset.page = String(i);
    box.style.width = `${width}px`;
    box.style.height = `${(width * vp.height) / vp.width}px`;
    boxes.push(box);
  }
  pagesEl.replaceChildren(...boxes);
  pagesEl.scrollTop = keep * pagesEl.scrollHeight;
  boxes.forEach((b) => pageObserver!.observe(b));
  void oldTask?.destroy();
}

async function draw(n: number) {
  if (!doc || drawn.has(n)) return;
  drawn.add(n);
  const current = doc;
  const box = pagesEl.querySelector<HTMLElement>(`.page[data-page="${n}"]`);
  if (!box) return;
  const page = await current.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: (box.clientWidth / base.width) * (window.devicePixelRatio || 1) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  await page.render({ canvas, viewport }).promise;
  if (doc === current) box.replaceChildren(canvas);
}

// Redraw at the new width when the panel is resized.
let resizeTimer = 0;
new ResizeObserver(() => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    if (!doc || !pdfUrl) return;
    const width = Math.min(pagesEl.clientWidth - 32, 1400);
    const first = pagesEl.querySelector<HTMLElement>(".page");
    if (!first || Math.abs(first.clientWidth - width) < 2) return;
    for (const box of pagesEl.querySelectorAll<HTMLElement>(".page")) {
      const ratio = box.clientHeight / box.clientWidth;
      box.style.width = `${width}px`;
      box.style.height = `${width * ratio}px`;
      box.replaceChildren();
    }
    drawn = new Set();
    pagesEl.querySelectorAll<HTMLElement>(".page").forEach((b) => {
      pageObserver?.unobserve(b);
      pageObserver?.observe(b);
    });
  }, 150);
}).observe(pagesEl);

// Load the engine while the project downloads.
void start().catch(() => {});
tell({ type: "ready" });
