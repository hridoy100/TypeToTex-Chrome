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
import { gunzip, inverse, parseSyncTex, type SyncTex } from "../lib/browser/synctex";
import { percent, scaleFor, scaled, step, type Zoom } from "../lib/overleaf/zoom";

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
  if (msg.type === "layout") fitToolbar(msg);
  if (msg.type === "goto-failed") status(`That's ${msg.file}, line ${msg.line}: open it from Overleaf's file list.`);
});

/**
 * The page extends the panel into Overleaf's toolbar row, leaving Overleaf's own
 * buttons (the notch) uncovered: the controls go in the rest of that row, in the
 * toolbar's colours.
 */
function fitToolbar({ notch, row, colors }: { notch: number; row: number; colors: { bg: string; fg: string } | null }) {
  const root = document.documentElement.style;
  const inToolbar = notch > 0 && row > 0;
  document.body.classList.toggle("in-toolbar", inToolbar);
  fitRow();
  if (!inToolbar) return;
  root.setProperty("--notch", `${notch}px`);
  root.setProperty("--row", `${row}px`);
  if (colors) {
    root.setProperty("--tb-bg", colors.bg);
    root.setProperty("--tb-fg", colors.fg);
    const rgb = colors.bg.match(/[\d.]+/g)?.map(Number) ?? [255, 255, 255];
    const light = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] > 140;
    document.body.classList.toggle("dark-toolbar", !light);
  }
  fitRow();
}

/** If the controls don't fit beside Overleaf's buttons, the file and engine controls go on a second row. */
function fitRow() {
  const bar = document.querySelector<HTMLElement>(".bar")!;
  document.body.classList.remove("two-rows");
  if (document.body.classList.contains("in-toolbar") && bar.scrollWidth > bar.clientWidth + 1) document.body.classList.add("two-rows");
}
new ResizeObserver(() => fitRow()).observe(document.body);

/** The panel was closed: let go of the project and the PDF. */
function release() {
  sync = null;
  generation++;
  project = null;
  carried.clear();
  void docTask?.destroy();
  docTask = null;
  doc = null;
  sizes = [];
  drawn = new Map();
  pageObserver?.disconnect();
  if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  pdfUrl = null;
  downloadButton.disabled = true;
  problemsEl.replaceChildren();
  drawer.classList.remove("has-problems", "has-errors");
  pagesEl.replaceChildren(Object.assign(document.createElement("p"), { className: "empty", textContent: "Downloading the project from Overleaf…" }));
  mainSelect.replaceChildren();
  status("Waiting for the project…");
  recompileButton.disabled = false;
}

// ---- The panel ---------------------------------------------------------------

const logo = `<svg viewBox="0 0 256 256" aria-hidden="true"><rect width="256" height="256" rx="56" fill="#450A0A"/><g stroke-linecap="round"><path d="M84 156H172" stroke="#F87171" stroke-width="20"/><path d="M128 120V192" stroke="#450A0A" stroke-width="44" stroke-linecap="butt"/><path d="M128 96V204" stroke="#FFF7ED" stroke-width="28"/><path d="M60 86H196" stroke="#450A0A" stroke-width="44"/><path d="M60 86H196" stroke="#FCA5A5" stroke-width="28"/></g></svg>`;

document.body.innerHTML = `
  <div class="bar">
    <span class="notch"></span>
    <span class="brand" title="TypeToTeX">${logo}</span>
    <select id="main" title="Main file"></select>
    <select id="engine" title="Engine">
      <option value="pdflatex">pdfLaTeX</option>
      <option value="xelatex">XeLaTeX</option>
      <option value="lualatex">LuaLaTeX</option>
    </select>
    <button id="recompile" class="primary">Recompile</button>
    <button id="download" class="icon" disabled title="Download PDF" aria-label="Download PDF">⤓</button>
    <span class="spacer"></span>
    <span class="break"></span>
    <span class="zoom">
      <button id="zoom-out" title="Zoom out (Ctrl/⌘ −)" aria-label="Zoom out">−</button>
      <select id="zoom" title="Zoom">
        <option value="" hidden selected>100%</option>
        <option value="width">Fit to width</option>
        <option value="page">Fit to page</option>
        <option value="0.5">50%</option>
        <option value="0.75">75%</option>
        <option value="1">100%</option>
        <option value="1.25">125%</option>
        <option value="1.5">150%</option>
        <option value="2">200%</option>
        <option value="3">300%</option>
        <option value="4">400%</option>
      </select>
      <button id="zoom-in" title="Zoom in (Ctrl/⌘ +)" aria-label="Zoom in">+</button>
    </span>
    <button id="close" class="icon" title="Close: back to Overleaf's PDF" aria-label="Close">✕</button>
  </div>
  <div id="pages" class="pages"><p class="empty">Downloading the project from Overleaf…</p></div>
  <section id="drawer" class="drawer">
    <button id="drawer-head" class="drawer-head" aria-expanded="true" aria-controls="problems">
      <span id="status" class="status">Waiting for the project…</span>
      <span class="counts"><span class="chevron" aria-hidden="true"></span><span id="drawer-title"></span></span>
      <span class="hint"></span>
    </button>
    <div id="problems" class="problems"></div>
  </section>`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const mainSelect = $<HTMLSelectElement>("main");
const engineSelect = $<HTMLSelectElement>("engine");
const recompileButton = $<HTMLButtonElement>("recompile");
const downloadButton = $<HTMLButtonElement>("download");
const statusEl = $("status");
const problemsEl = $("problems");
const drawer = $("drawer");
const drawerHead = $<HTMLButtonElement>("drawer-head");

// The problem list sits at the bottom; its title bar minimizes it. The choice is remembered.
let minimized = localStorage.getItem("typetotex:problems-minimized") === "1";
function setMinimized(value: boolean) {
  minimized = value;
  localStorage.setItem("typetotex:problems-minimized", value ? "1" : "0");
  drawer.classList.toggle("min", value);
  drawerHead.setAttribute("aria-expanded", String(!value));
  drawerHead.querySelector(".hint")!.textContent = value ? "Show" : "Minimize";
}
drawerHead.onclick = () => drawer.classList.contains("has-problems") && setMinimized(!minimized);
setMinimized(minimized);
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
    sync = result.synctex ? { bytes: result.synctex, dir: result.projectDir, parsed: null } : null;
    await showPdf(result.pdf, `${stem}.pdf`);
    // The counts are next to it, in the problem bar.
    status(`Compiled in ${seconds} s`, errors > 0);
    tell({ type: "status", state: errors ? "error" : "done" });
  } else {
    fail(`No PDF: TeX stopped after ${seconds} s`);
    if (!errors) pagesEl.replaceChildren(Object.assign(document.createElement("pre"), { className: "log", textContent: result.log.slice(-6000) }));
  }
}

function showProblems(list: Diagnostic[]) {
  const order = { error: 0, warning: 1, info: 2 };
  const shown = list.filter((d) => d.severity !== "info").sort((a, b) => order[a.severity] - order[b.severity]).slice(0, 200);
  const errors = shown.filter((d) => d.severity === "error").length;
  const warnings = shown.length - errors;
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  $("drawer-title").textContent = [errors && count(errors, "error"), warnings && count(warnings, "warning")].filter(Boolean).join(", ");
  drawer.classList.toggle("has-problems", shown.length > 0);
  drawer.classList.toggle("has-errors", errors > 0);
  problemsEl.replaceChildren(
    ...shown.map((d) => {
      const row = document.createElement("div");
      row.className = `problem ${d.severity}`;
      if (d.file && d.line) {
        row.classList.add("link");
        row.title = "Show in the editor";
        row.onclick = () => tell({ type: "goto", file: d.file, line: d.line });
      }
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
/** Each page's size in PDF points. */
let sizes: Array<{ width: number; height: number }> = [];
/** The scale each page was last drawn at. */
let drawn = new Map<number, number>();
let pageObserver: IntersectionObserver | null = null;
let zoom: Zoom = "width";
/** CSS pixels per PDF point, from the zoom. */
let scale = 1;

const zoomSelect = $<HTMLSelectElement>("zoom");
const room = () => [pagesEl.clientWidth - 32, pagesEl.clientHeight - 32] as const;

async function showPdf(bytes: Uint8Array, fileName: string) {
  if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  pdfUrl = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  downloadButton.disabled = false;
  downloadButton.onclick = () => Object.assign(document.createElement("a"), { href: pdfUrl!, download: fileName }).click();

  // Keep the reading position across recompiles.
  const keepY = pagesEl.scrollHeight ? pagesEl.scrollTop / pagesEl.scrollHeight : 0;
  const keepX = pagesEl.scrollLeft;
  const task = pdfjs.getDocument({ data: bytes.slice() });
  const next = await task.promise;
  const oldTask = docTask;
  docTask = task;
  doc = next;
  drawn = new Map();
  pageObserver?.disconnect();
  pageObserver = new IntersectionObserver((seen) => seen.forEach((s) => s.isIntersecting && void draw(Number((s.target as HTMLElement).dataset.page))), { root: pagesEl, rootMargin: "800px 400px" });

  sizes = [];
  const boxes: HTMLElement[] = [];
  for (let i = 1; i <= next.numPages; i++) {
    const vp = (await next.getPage(i)).getViewport({ scale: 1 });
    sizes.push({ width: vp.width, height: vp.height });
    const box = document.createElement("div");
    box.className = "page";
    box.dataset.page = String(i);
    boxes.push(box);
  }
  pagesEl.replaceChildren(...boxes);
  layout();
  pagesEl.scrollTop = keepY * pagesEl.scrollHeight;
  pagesEl.scrollLeft = keepX;
  void oldTask?.destroy();
}

/**
 * Size every page for the current zoom. The point at (x, y) in the visible
 * area stays put, so zooming at the pointer zooms into what's under it.
 */
function layout(at?: { x: number; y: number }) {
  if (!sizes.length) return;
  const before = scale;
  scale = scaleFor(zoom, sizes, ...room());
  pagesEl.style.setProperty("--total-scale-factor", String(scale));
  const x = at?.x ?? pagesEl.clientWidth / 2;
  const y = at?.y ?? 0;
  const contentX = pagesEl.scrollLeft + x;
  const contentY = pagesEl.scrollTop + y;
  pagesEl.querySelectorAll<HTMLElement>(".page").forEach((box, i) => {
    box.style.width = `${Math.round(sizes[i].width * scale)}px`;
    box.style.height = `${Math.round(sizes[i].height * scale)}px`;
  });
  if (before !== scale && before > 0) {
    const ratio = scale / before;
    pagesEl.scrollLeft = contentX * ratio - x;
    pagesEl.scrollTop = contentY * ratio - y;
  }
  (zoomSelect.options[0] as HTMLOptionElement).textContent = percent(scale);
  zoomSelect.value = "";
  redrawSoon();
}

// Pages keep their old drawing (stretched) until they are redrawn sharp.
let redrawTimer = 0;
function redrawSoon() {
  clearTimeout(redrawTimer);
  redrawTimer = window.setTimeout(() => {
    pagesEl.querySelectorAll<HTMLElement>(".page").forEach((b) => {
      pageObserver?.unobserve(b);
      pageObserver?.observe(b);
    });
  }, 120);
}

async function draw(n: number) {
  const at = scale;
  if (!doc || drawn.get(n) === at) return;
  drawn.set(n, at);
  const current = doc;
  const box = pagesEl.querySelector<HTMLElement>(`.page[data-page="${n}"]`);
  if (!box) return;
  const page = await current.getPage(n);
  const viewport = page.getViewport({ scale: at * (window.devicePixelRatio || 1) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  await page.render({ canvas, viewport }).promise;
  if (doc === current && scale === at) {
    // The text layer is laid out in page units, so one serves every zoom.
    let text = box.querySelector<HTMLElement>(".textLayer");
    if (!text) {
      text = document.createElement("div");
      text.className = "textLayer";
      const layer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport: page.getViewport({ scale: 1 }) });
      void layer.render().catch(() => {});
    }
    box.replaceChildren(canvas, text);
  }
  else if (drawn.get(n) === at) drawn.delete(n);
}

function setZoom(next: Zoom, at?: { x: number; y: number }) {
  zoom = next;
  if (storage) void storage.set({ "overleaf:zoom": next });
  layout(at);
}

zoomSelect.onchange = () => {
  const v = zoomSelect.value;
  if (v) setZoom(v === "width" || v === "page" ? v : Number(v));
};
$("zoom-in").onclick = () => setZoom(step(scale, 1));
$("zoom-out").onclick = () => setZoom(step(scale, -1));

// Ctrl/⌘ + scroll, or a trackpad pinch (which arrives as Ctrl + wheel), zooms at the pointer.
pagesEl.addEventListener(
  "wheel",
  (e) => {
    if (!(e.ctrlKey || e.metaKey) || !sizes.length) return;
    e.preventDefault();
    const box = pagesEl.getBoundingClientRect();
    const at = { x: e.clientX - box.left, y: e.clientY - box.top };
    // A mouse wheel moves in big notches: one preset per notch. A pinch sends small steps: follow them.
    if (Math.abs(e.deltaY) >= 40) setZoom(step(scale, e.deltaY < 0 ? 1 : -1), at);
    else setZoom(scaled(scale, Math.exp(-e.deltaY * 0.01)), at);
  },
  { passive: false },
);

// Ctrl/⌘ +, − and 0, while the panel has the focus.
window.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || !sizes.length) return;
  if (e.key === "=" || e.key === "+") setZoom(step(scale, 1));
  else if (e.key === "-") setZoom(step(scale, -1));
  else if (e.key === "0") setZoom("width");
  else return;
  e.preventDefault();
});

// ---- From the PDF to the source -------------------------------------------------

let sync: { bytes: Uint8Array; dir: string; parsed: Promise<SyncTex> | null } | null = null;

// Double-click a spot in the PDF: Overleaf's editor goes to the line that made it.
pagesEl.addEventListener("dblclick", async (e) => {
  const box = (e.target as HTMLElement).closest<HTMLElement>(".page");
  if (!box || !sync) return;
  const r = box.getBoundingClientRect();
  const x = (e.clientX - r.left) / scale;
  const y = (e.clientY - r.top) / scale;
  const current = sync;
  current.parsed ??= gunzip(current.bytes).then(parseSyncTex);
  const spot = inverse(await current.parsed, current.dir, Number(box.dataset.page), x, y);
  if (spot && sync === current) tell({ type: "goto", file: spot.file, line: spot.line });
  else if (!spot) status("No source line for that spot.");
});

// Fit modes follow the panel's size.
let resizeTimer = 0;
new ResizeObserver(() => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => typeof zoom !== "number" && layout(), 150);
}).observe(pagesEl);

// The last zoom chosen, on any project.
storage?.get("overleaf:zoom").then((r: Record<string, unknown>) => {
  const z = r["overleaf:zoom"];
  if (z === "width" || z === "page" || typeof z === "number") zoom = z;
});

// Load the engine while the project downloads.
void start().catch(() => {});
tell({ type: "ready" });
