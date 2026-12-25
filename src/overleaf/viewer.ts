// The TypeToTeX panel shown on top of an Overleaf project. The content script
// (extension/overleaf.js) downloads the project as a .zip from Overleaf with
// the person's own session and hands it over; this page compiles it with the
// same TeX worker as the editor and shows the PDF. It also holds the language
// model for Improve writing (writing.ts) and AI Fix (fix.ts), whose changes the
// content script makes in Overleaf's editor.
import "./viewer.css";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { Diagnostic, Engine, PdfSpot } from "../lib/api";
import { hints, localize, parseLog } from "../lib/browser/diagnostics";
import type { CompileJob, CompileResult, JobFile, WorkerReply } from "../lib/browser/tex/protocol";
import { guessEngine, mainCandidates } from "../lib/overleaf/project";
import { unzip } from "../lib/overleaf/zip";
import { forward, gunzip, inverse, parseSyncTex, type SyncTex } from "../lib/browser/synctex";
import { ENDLESS, traceErrors } from "../lib/browser/compiler";
import { changed, sameLine } from "../lib/overleaf/edits";
import { offerFix, stopFixes, type FileChange, type FixHost } from "./fix";
import { Live, type Run, type Typed } from "./live";
import { WritingView } from "./writing";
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
  if (msg.type === "zip") void received(msg.projectId, msg.name, msg.data, msg.typed);
  if (msg.type === "recompile") recompileSoon();
  if (msg.type === "typed") typing(msg);
  if (msg.type === "unwatched") lastTyped = null; // what's typed from here on isn't heard
  if (msg.type === "show-in-pdf") void showInPdf(msg);
  if (msg.type === "show-in-code") void showInCode();
  if (msg.type === "compiling") {
    recompileButton.disabled = true;
    writing.close();
  }
  if (msg.type === "write") writing.open(msg);
  if (msg.type === "write-failed") writing.fail(msg.message);
  if (msg.type === "applied") {
    applying.get(msg.id)?.(msg.problem);
    applying.delete(msg.id);
  }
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
function fitToolbar({ notch, row, colors, sheet }: { notch: number; row: number; colors: { bg: string; fg: string } | null; sheet: boolean }) {
  document.body.classList.toggle("sheet", sheet);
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
const fitting = new ResizeObserver(() => fitRow());
fitting.observe(document.body);

// ---- Changing Overleaf's editor ----------------------------------------------

const applying = new Map<number, (problem: string) => void>();
let applyId = 0;
/** Ask the page to make changes: in the open file, or in the files named. Resolves to why it couldn't, or "". */
function applyInEditor(what: { files: FileChange[] } | { changes: FileChange["changes"] }): Promise<string> {
  const id = ++applyId;
  return new Promise((resolve) => {
    applying.set(id, resolve);
    tell({ type: "apply", id, ...what });
  });
}

/** Fixes just made in the editor, which reach Overleaf's copy of the project a moment later. */
let expected: FileChange[] = [];
let waits = 0;

/** Whether a file of the project is exactly this text. */
function has(entries: Array<{ bytes: Uint8Array }>, text: string) {
  const want = new TextEncoder().encode(text);
  return entries.some(({ bytes }) => bytes.length === want.length && bytes.every((b, i) => b === want[i]));
}

/**
 * The project arrived. If it doesn't have the fix that was just applied yet, or what was just
 * typed (`typed` is the text of the file being edited), ask for it again.
 */
async function received(id: string, name: string, data: ArrayBuffer, typed: string | null) {
  if ((expected.length && waits < 5) || (typed && waits < 2)) {
    const mine = generation;
    const entries = await unzip(data.slice(0)).catch(() => []);
    if (mine !== generation) return;
    const decoder = new TextDecoder();
    const arrived = expected.every((f) => {
      const entry = entries.find((e) => e.path === f.path);
      const text = entry ? decoder.decode(entry.bytes).replace(/\r\n/g, "\n") : "";
      return f.changes.every((c) => text.includes(changed(c)));
    });
    if (!arrived || (typed && waits < 2 && !has(entries, typed))) {
      waits++;
      setTimeout(() => mine === generation && tell({ type: "need-zip" }), arrived ? 500 : 1000);
      return;
    }
  }
  expected = [];
  waits = 0;
  await build(id, name, data);
}

/** Asked to compile while still at it: do it once more after. */
let again = false;
function recompileSoon() {
  if (recompileButton.disabled) again = true;
  else recompileButton.click();
}
/** Finished, with a PDF or without. */
function idle() {
  recompileButton.disabled = false;
  if (!again) return catchUp(); // typed while it compiled
  again = false;
  recompileButton.click();
}

/** The panel was closed: let go of the project and the PDF. */
function release() {
  again = false;
  waits = 0;
  live.stop();
  listed = "";
  lastTyped = null;
  shownTexts = new Map();
  kept = null;
  stopFixes();
  writing.reset();
  writing.root.hidden = true;
  expected = [];
  diagnostics = [];
  document.body.classList.remove("has-project");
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
    <button id="recompile" class="primary" title="Compile again (Ctrl/⌘ S)">Recompile</button>
    <label id="live-label" title="Live preview: the PDF follows your typing"><input id="live" type="checkbox" checked />Live</label>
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
  <section id="writing" class="writing" hidden></section>
  <div id="pages" class="pages"><p class="empty">Downloading the project from Overleaf…</p></div>
  <section id="drawer" class="drawer">
    <button id="drawer-head" class="drawer-head" aria-expanded="true" aria-controls="problems">
      <span id="status" class="status">Waiting for the project…</span>
      <span class="counts"><span class="chevron" aria-hidden="true"></span><span id="drawer-title"></span></span>
      <span class="hint"></span>
    </button>
    <div id="problems" class="problems"></div>
  </section>`;

// Some controls appear only once the project is here, and the file name sets how wide its menu is.
for (const control of document.querySelector(".bar")!.children) fitting.observe(control);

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
// Opened only to improve some text: until the page says how the panel lies, that's all it shows.
document.body.classList.toggle("sheet", location.hash === "#writing");
const pagesEl = $("pages");
const writing = new WritingView($("writing"), {
  apply: (change) => applyInEditor({ changes: [change] }),
  // Opened without compiling, there's nothing under it to go back to.
  onclose() {
    tell({ type: "writing-closed" });
    if (!project && !recompileButton.disabled) tell({ type: "close" });
  },
});

recompileButton.onclick = () => {
  status("Downloading the project from Overleaf…");
  recompileButton.disabled = true;
  writing.close();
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

const liveBox = $<HTMLInputElement>("live");
/** The content script watches the editor only while there's a live preview to feed. */
const tellLive = () => tell({ type: "live", on: liveBox.checked });
liveBox.onchange = () => {
  if (storage) void storage.set({ "overleaf:live": liveBox.checked });
  tellLive();
  if (liveBox.checked) return;
  live.stop();
  if (project) status("Live preview is off. Recompile to see your changes.");
};

function fail(message: string) {
  status(message, true);
  tell({ type: "status", state: "error" });
  idle();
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
    document.body.classList.add("has-project");
    mainSelect.replaceChildren(...candidates.map((p) => new Option(p, p, false, p === main)));
    engineSelect.value = saved.engine ?? guessEngine(texts.get(main) ?? "");
    await compile();
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  }
}

/** Copies of the project's files for the worker, which takes the bytes it's given. */
const copies = (files: JobFile[]) => files.map((f) => ({ path: f.path, contents: typeof f.contents === "string" ? f.contents : f.contents.slice() }));
const buffers = (files: JobFile[]) => files.flatMap((f) => (typeof f.contents === "string" ? [] : [f.contents.buffer as ArrayBuffer]));

/** What the log says went wrong, put where the mistakes are. */
function problemsIn(result: CompileResult, files: JobFile[], texts: Map<string, string>): Diagnostic[] {
  const found = traceErrors(localize(parseLog(result.log), result.projectDir, new Set(files.map((f) => f.path))), Object.fromEntries(texts));
  return [...hints(found), ...found];
}

/** Every problem of the last build. */
let diagnostics: Diagnostic[] = [];
/** How long the last build took, in ms: a trial run gets a few times that. */
let took = 0;

const fixHost: FixHost = {
  mainFile: () => mainSelect.value,
  files: () => project?.files.map((f) => f.path) ?? [],
  textOf(path) {
    const known = project?.texts.get(path);
    if (known !== undefined) return known;
    const bytes = project?.files.find((f) => f.path === path)?.contents;
    return bytes instanceof Uint8Array ? new TextDecoder().decode(bytes) : null;
  },
  problems: () => diagnostics,
  /** Typeset once with some files changed in memory. The references kept between builds stay as they are. */
  async checkBuild(changes) {
    if (!project) return [];
    const main = mainSelect.value;
    const files = [...copies(project.files.filter((f) => !(f.path in changes))), ...Object.entries(changes).map(([path, contents]) => ({ path, contents }))];
    const carry = copies(carried.get(main) ?? []);
    const { texts, dirs } = project;
    try {
      const result = await run({ engine: engineFor(), mode: "fast", stem: stemOf(main), entry: main, files, dirs, carry }, buffers([...files, ...carry]), Math.max(15_000, took * 4));
      return problemsIn(result, files, new Map([...texts, ...Object.entries(changes).filter(([p]) => p.endsWith(".tex"))]));
    } catch (e) {
      if (e === ENDLESS) return [{ severity: "error", file: null, line: null, message: ENDLESS }];
      throw e;
    }
  },
  async apply(files) {
    const problem = await applyInEditor({ files });
    if (problem) return problem;
    expected = files;
    waits = 0;
    status("Fix applied. Waiting for Overleaf to save it…");
    recompileButton.disabled = true;
    tell({ type: "need-zip" });
    return "";
  },
};

const stemOf = (main: string) => main.slice(main.lastIndexOf("/") + 1).replace(/\.tex$/, "");
// LuaLaTeX crashes in this BusyTeX build; XeLaTeX handles the same fontspec/Unicode documents.
const engineFor = (): Engine => (engineSelect.value === "lualatex" ? "xelatex" : (engineSelect.value as Engine));

// ---- Live preview ----------------------------------------------------------------

/** The editor's text as last heard, and the texts the shown PDF was made from. */
let lastTyped: Typed | null = null;
let shownTexts = new Map<string, string>();
/** The project the worker still holds from its last run, with the .tex files it was given; null after any other run. */
let kept: { files: JobFile[]; main: string; engine: Engine; sent: Map<string, string> } | null = null;
/** Bumped by each full compile, which overtakes live runs. */
let compiles = 0;
/** The problems listed, to leave the list (and a fix being looked at) alone while it's the same. */
let listed = "";

async function liveRun({ path, text }: Typed, retried = false): Promise<Run<CompileResult> | null> {
  if (!project) return null;
  const mine = compiles;
  const { files: originals, dirs } = project;
  const main = mainSelect.value;
  const engine = engineFor();
  // Other files as in the shown PDF, so an unfinished line in one doesn't hold up the next.
  const texts = new Map([...shownTexts, [path, text]]);
  const keep = kept !== null && kept.files === originals && kept.main === main && kept.engine === engine;
  const files: JobFile[] = keep
    ? [...texts].filter(([p, t]) => kept!.sent.get(p) !== t).map(([p, contents]) => ({ path: p, contents }))
    : [...copies(originals.filter((f) => !texts.has(f.path))), ...[...texts].map(([p, contents]) => ({ path: p, contents }))];
  const carry = copies(carried.get(main) ?? []);
  let result: CompileResult;
  try {
    result = await run({ engine, mode: "live", stem: stemOf(main), entry: main, files, dirs, carry, keep }, buffers([...files, ...carry]), Math.max(8000, took * 4), { files: originals, main, engine, sent: texts });
  } catch (e) {
    if (mine !== compiles) return null;
    // A crash isn't the document's fault: once more, with a new engine.
    if (e !== ENDLESS && !retried) return liveRun({ path, text, line: 0 }, true);
    const message = e === ENDLESS ? ENDLESS : `The TeX engine stopped: ${String(e).split("\n")[0]}`;
    return { result: null as never, hasPdf: false, rerun: false, problems: [{ severity: "error", file: null, line: null, message }] };
  }
  if (mine !== compiles || !project) return null;
  return { result, hasPdf: result.pdf !== null, rerun: result.rerun ?? false, problems: problemsIn(result, originals, texts) };
}

const live = new Live<CompileResult>({
  run: (typed) => liveRun(typed),
  async show({ result }, { path, text, line }) {
    const mine = compiles;
    const main = mainSelect.value;
    shownTexts = new Map([...shownTexts, [path, text]]);
    carried.set(main, result.carry);
    await showPdf(result.pdf!, `${stemOf(main)}.pdf`, () => {
      sync = result.synctex ? { bytes: result.synctex, dir: result.projectDir, parsed: null, texts: shownTexts } : null;
    });
    if (mine === compiles) await follow(path, line);
  },
  report(state, problems, line) {
    if (state === "typing") return status(`Live · waiting for you to finish${line ? ` line ${line}` : ""}`);
    if (problems) {
      diagnostics = problems;
      showProblems(problems);
    }
    if (state === "error") return status("Live · the PDF leaves out the unfinished change", true);
    // Another file can still have a change that was left out.
    const open = lastTyped?.path;
    const other = [...(project?.texts ?? [])].find(([p, t]) => p !== open && shownTexts.has(p) && shownTexts.get(p) !== t)?.[0];
    if (other) status(`Live · an unfinished change in ${other} is left out`, true);
    else status("Live · up to date");
  },
});

/** The text of the file open in the editor, sent as it changes. */
function typing({ file, text, line }: { file: string | null; text: string; line: number }) {
  // While another file opens, the list can already name it when the text is still the last one's.
  const texts = project?.texts;
  const same = (path: string) => (lastTyped?.path === path ? lastTyped.text : texts?.get(path)) === text;
  if (file && !same(file) && lastTyped && lastTyped.path !== file && lastTyped.text === text) return;
  const path = file ?? [...(texts?.keys() ?? [])].find(same) ?? lastTyped?.path;
  if (!path) return;
  lastTyped = { path, text, line };
  catchUp();
}

/** Typeset the editor's text, if it isn't what was typeset last. */
function catchUp() {
  if (!project || !lastTyped || !liveBox.checked || recompileButton.disabled) return;
  const { path, text } = lastTyped;
  // Only .tex files of the project: a .bib or a package needs a full compile.
  if (!project.texts.has(path) || project.texts.get(path) === text) return;
  // AI Fix and the next full compile work on the text as it is now.
  project.texts.set(path, text);
  const at = project.files.findIndex((f) => f.path === path);
  if (at >= 0) project.files[at] = { path, contents: new TextEncoder().encode(text) };
  live.type(lastTyped);
}

/** When the PDF was last scrolled by hand: then it isn't moved for a while. */
let scrolledAt = 0;
for (const type of ["wheel", "pointerdown", "keydown"] as const) window.addEventListener(type, () => (scrolledAt = Date.now()), { passive: true, capture: true });

/** Bring what's being typed into view, if it's somewhere else in the PDF. */
async function follow(path: string, line: number) {
  if (Date.now() - scrolledAt < 5000 || !sync) return;
  const current = sync;
  const spot = forward(await parsedSync(current), current.dir, path, line);
  if (!spot || sync !== current || Date.now() - scrolledAt < 5000) return;
  const page = pagesEl.querySelector(`.page[data-page="${spot.page}"]`)?.getBoundingClientRect();
  const view = pagesEl.getBoundingClientRect();
  if (!page) return;
  const top = page.top + spot.y * scale;
  if (top < view.top || top + spot.height * scale > view.bottom) reveal(spot);
}

async function compile() {
  if (!project) return;
  compiles++;
  listed = "";
  live.stop();
  stopFixes();
  const main = mainSelect.value;
  const asked = engineSelect.value as Engine;
  const engine = engineFor();
  const stem = stemOf(main);
  recompileButton.disabled = true;
  tell({ type: "status", state: "compiling" });
  status(`Compiling ${main} with ${engine === "xelatex" ? "XeLaTeX" : "pdfLaTeX"}…`);
  const started = performance.now();
  const mine = generation;

  // The worker takes the file bytes, so send copies and keep the originals for the next build.
  const { files: originals } = project;
  const texts = new Map(project.texts);
  const files = copies(originals);
  const carry = copies(carried.get(main) ?? []);
  let result: CompileResult;
  try {
    result = await run(
      { engine, mode: "full", stem, entry: main, files, dirs: project.dirs, carry },
      buffers([...files, ...carry]),
      undefined,
      { files: originals, main, engine, sent: new Map(texts) },
    );
  } catch (e) {
    return fail(`The TeX engine stopped: ${String(e).split("\n")[0]}`);
  }
  if (mine !== generation) return; // closed while it ran
  carried.set(main, result.carry);
  shownTexts = texts;

  took = performance.now() - started;
  const found = (diagnostics = problemsIn(result, originals, texts));
  const notes: Diagnostic[] = asked === "lualatex" ? [{ severity: "warning", file: null, line: null, message: "LuaLaTeX isn't available in the browser yet, so this was built with XeLaTeX." }] : [];
  showProblems([...found, ...notes]);
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  const errors = found.filter((d) => d.severity === "error").length;
  live.reset(texts, found);

  if (result.pdf) {
    await showPdf(result.pdf, `${stem}.pdf`, () => {
      sync = result.synctex ? { bytes: result.synctex, dir: result.projectDir, parsed: null, texts } : null;
    });
    // The counts are next to it, in the problem bar.
    status(`Compiled in ${seconds} s`, errors > 0);
    tell({ type: "status", state: errors ? "error" : "done" });
    idle();
  } else {
    fail(`No PDF: TeX stopped after ${seconds} s`);
    if (!errors) pagesEl.replaceChildren(Object.assign(document.createElement("pre"), { className: "log", textContent: result.log.slice(-6000) }));
  }
}

function showProblems(list: Diagnostic[]) {
  const order = { error: 0, warning: 1, info: 2 };
  const shown = list.filter((d) => d.severity !== "info").sort((a, b) => order[a.severity] - order[b.severity]).slice(0, 200);
  const errors = shown.filter((d) => d.severity === "error").length;
  const now = JSON.stringify(shown);
  if (now === listed) return;
  listed = now;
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
        row.onclick = () => goTo(d.file!, d.line!, project?.texts);
      }
      const where = d.file ? `${d.file}${d.line ? `:${d.line}` : ""}` : "";
      row.innerHTML = `<span class="kind"></span> <span class="where"></span><span class="msg"></span>`;
      row.querySelector(".kind")!.textContent = d.severity === "error" ? "Error" : "Warning";
      row.querySelector(".where")!.textContent = where;
      row.querySelector(".msg")!.textContent = d.message;
      if (d.severity === "error") queueMicrotask(() => void offerFix(d, row, fixHost));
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
      if (msg.type === "result") return p.resolve(msg.result);
      p.reject(msg.message);
      // It crashed, and may be left in any state: the next run gets a new one.
      if (worker === w && !pending.size) {
        w.terminate();
        worker = null;
        ready = null;
        kept = null;
      }
    };
    w.onerror = (e) => reject(e.message || "The TeX engine couldn't start");
  });
  w.postMessage({ type: "init" });
  ready.catch(() => (ready = null));
  return ready;
}

/** `limit` stops a trial run that goes on too long: some mistakes make TeX loop forever. */
async function run(job: CompileJob, transfer: Transferable[], limit?: number, holds: typeof kept = null): Promise<CompileResult> {
  await start();
  kept = holds;
  const id = nextId++;
  let timer = 0;
  const result = new Promise<CompileResult>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker!.postMessage({ type: "compile", id, job }, transfer);
    if (limit) timer = window.setTimeout(() => {
      worker?.terminate();
      worker = null;
      ready = null;
      kept = null;
      const waiting = [...pending.values()];
      pending.clear();
      waiting.forEach((p) => p.reject(ENDLESS));
    }, limit);
  });
  result.catch(() => (kept = null));
  return result.finally(() => clearTimeout(timer));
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
/** Screen pixels per CSS pixel. */
const density = () => window.devicePixelRatio || 1;
/** A length moved to whole screen pixels: a drawing that starts or ends between two is smeared over both. */
const snap = (px: number) => Math.round(px * density()) / density();
const room = () => [pagesEl.clientWidth - 32, pagesEl.clientHeight - 32] as const;

/** Shows a PDF in place of the last one. `swapped` runs at the moment it takes over. */
async function showPdf(bytes: Uint8Array, fileName: string, swapped: () => void) {
  if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  pdfUrl = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  downloadButton.disabled = false;
  downloadButton.onclick = () => Object.assign(document.createElement("a"), { href: pdfUrl!, download: fileName }).click();

  const mine = generation;
  const task = pdfjs.getDocument({ data: bytes.slice() });
  const next = await task.promise;
  const measured = await Promise.all(
    Array.from({ length: next.numPages }, async (_, i) => {
      const { width, height } = (await next.getPage(i + 1)).getViewport({ scale: 1 });
      return { width, height };
    }),
  );
  if (mine !== generation) return void task.destroy(); // closed meanwhile
  const oldTask = docTask;
  docTask = task;
  doc = next;
  drawn = new Map();
  pageObserver?.disconnect();
  pageObserver = new IntersectionObserver((seen) => seen.forEach((s) => s.isIntersecting && void draw(Number((s.target as HTMLElement).dataset.page))), { root: pagesEl, rootMargin: "800px 400px" });

  sizes = measured;
  // The pages stay, with their old drawing until the new one is ready: nothing flickers or moves.
  const boxes = [...pagesEl.querySelectorAll<HTMLElement>(".page")];
  if (!boxes.length) pagesEl.replaceChildren();
  boxes.splice(sizes.length).forEach((b) => b.remove());
  for (let i = boxes.length + 1; i <= sizes.length; i++) {
    const box = document.createElement("div");
    box.className = "page";
    box.dataset.page = String(i);
    pagesEl.append(box);
  }
  swapped();
  layout();
  pagesEl.querySelectorAll(".page").forEach((b) => pageObserver!.observe(b));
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
  pagesEl.style.padding = `${snap(16)}px`;
  pagesEl.style.gap = `${snap(12)}px`;
  pagesEl.querySelectorAll<HTMLElement>(".page").forEach((box, i) => {
    const width = snap(sizes[i].width * scale);
    box.style.width = `${width}px`;
    box.style.height = `${snap(sizes[i].height * scale)}px`;
    // Centred by hand, to land on a whole screen pixel.
    box.style.marginLeft = `${Math.max(0, snap((pagesEl.clientWidth - width) / 2 - snap(16)))}px`;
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

/** The document each page's text layer is of. */
const layerOf = new WeakMap<HTMLElement, PDFDocumentProxy>();

async function draw(n: number) {
  const current = doc;
  try {
    await drawPage(n);
  } catch (e) {
    if (doc === current) throw e; // else a newer PDF took over while it was drawing
  }
}

async function drawPage(n: number) {
  const at = scale;
  const dpr = density();
  if (!doc || drawn.get(n) === at) return;
  drawn.set(n, at);
  const current = doc;
  const box = pagesEl.querySelector<HTMLElement>(`.page[data-page="${n}"]`);
  if (!box) return;
  const page = await current.getPage(n);
  const viewport = page.getViewport({ scale: at * dpr });
  const canvas = document.createElement("canvas");
  // Exactly the screen pixels of the page's box, so nothing is stretched.
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  if (doc === current && scale === at && density() === dpr) {
    // The text layer is laid out in page units, so one serves every zoom.
    let text = box.querySelector<HTMLElement>(".textLayer");
    if (!text || layerOf.get(box) !== current) {
      layerOf.set(box, current);
      text = document.createElement("div");
      text.className = "textLayer";
      const layer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport: page.getViewport({ scale: 1 }) });
      void layer.render().catch(() => {});
    }
    box.replaceChildren(canvas, text, ...box.querySelectorAll(".spot"));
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

// The compile shortcuts, while the panel has the focus.
window.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || !/^(s|enter)$/i.test(e.key)) return;
  e.preventDefault();
  if (project && !e.repeat) recompileSoon();
});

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

/** The shown PDF's SyncTeX data, and the .tex files it was made from. */
let sync: { bytes: Uint8Array; dir: string; parsed: Promise<SyncTex> | null; texts: Map<string, string> } | null = null;
const parsedSync = (s: NonNullable<typeof sync>) => (s.parsed ??= gunzip(s.bytes).then(parseSyncTex));

/** Show a line in Overleaf's editor, where the file may have changed since: its text says which line it is. */
function goTo(file: string, line: number, texts?: Map<string, string>) {
  tell({ type: "goto", file, line, text: texts?.get(file) ?? null });
}

/** How far below the top of the view the arrows look and show, in PDF points (an inch, as on Overleaf). */
const BELOW_TOP = 72;

/** The right arrow: the PDF at the editor's cursor. */
async function showInPdf({ file, text, line }: { file: string | null; text: string; line: number }) {
  const current = sync;
  if (!current) return status("There's no PDF to show it in yet.");
  // The file open in the editor, by its name in the file list, or by its text when that isn't known.
  const path = file && current.texts.has(file) ? file : [...current.texts].find(([, t]) => t === text)?.[0];
  if (!path) return status("The file open in the editor isn't part of this PDF.");
  const parsed = await parsedSync(current);
  const spot = forward(parsed, current.dir, path, sameLine(text, current.texts.get(path)!, line));
  if (sync !== current) return;
  if (!spot || !reveal(spot)) status(`${path} has nothing in this PDF.`);
}

/** Scroll to a spot of the PDF and mark it for a moment. False when its page isn't there. */
function reveal(spot: PdfSpot): boolean {
  const box = pagesEl.querySelector<HTMLElement>(`.page[data-page="${spot.page}"]`);
  if (!box) return false;
  const page = box.getBoundingClientRect();
  const view = pagesEl.getBoundingClientRect();
  pagesEl.scrollTop += page.top - view.top + (spot.y - BELOW_TOP) * scale;
  const left = page.left - view.left + spot.x * scale;
  if (left < 0 || left > view.width - 40) pagesEl.scrollLeft += left - 24;
  pagesEl.querySelectorAll(".spot").forEach((s) => s.remove());
  const mark = document.createElement("div");
  mark.className = "spot";
  Object.assign(mark.style, { left: `${(spot.x - 3) * scale}px`, top: `${(spot.y - 2) * scale}px`, width: `${(spot.width + 6) * scale}px`, height: `${(spot.height + 4) * scale}px` });
  mark.onanimationend = () => mark.remove();
  box.append(mark);
  return true;
}

/** The left arrow: the editor at the part of the PDF near the top of the view. */
async function showInCode() {
  const view = pagesEl.getBoundingClientRect();
  // Half a line further down: inside the line the right arrow puts there, not on its edge.
  const at = view.top + (BELOW_TOP + 6) * scale;
  // The page there, or the next one when that's between two.
  const box = [...pagesEl.querySelectorAll<HTMLElement>(".page")].find((b) => b.getBoundingClientRect().bottom > at);
  if (!box || !sync) return status("There's no PDF to go from yet.");
  const page = box.getBoundingClientRect();
  // A third of the way across: in the text, and in the first column when there are two.
  await openSource(box, page.width / scale / 3, Math.max(0, at - page.top) / scale);
}

/** Go to the line that made a spot of the PDF. */
async function openSource(box: HTMLElement, x: number, y: number) {
  const current = sync;
  if (!current) return;
  const spot = inverse(await parsedSync(current), current.dir, Number(box.dataset.page), x, y);
  if (!spot) return status("No source line for that spot.");
  if (sync !== current) return;
  // TeX credits a paragraph's end to the blank line after it: go to the text itself.
  const lines = current.texts.get(spot.file)?.split("\n") ?? [];
  let line = spot.line;
  while (line > 1 && lines[line - 1]?.trim() === "") line--;
  goTo(spot.file, line, current.texts);
}

// Double-click a spot in the PDF: Overleaf's editor goes to the line that made it.
pagesEl.addEventListener("dblclick", async (e) => {
  const box = (e.target as HTMLElement).closest<HTMLElement>(".page");
  if (!box || !sync) return;
  const r = box.getBoundingClientRect();
  await openSource(box, (e.clientX - r.left) / scale, (e.clientY - r.top) / scale);
});

// Fit modes follow the panel's size.
let resizeTimer = 0;
new ResizeObserver(() => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => layout(), 150);
}).observe(pagesEl);

// Browser zoom, or a window moved to another screen: draw again for its pixels.
let drawnFor = density();
window.addEventListener("resize", () => {
  if (density() === drawnFor) return;
  drawnFor = density();
  drawn.clear();
  layout();
});

// The last zoom chosen, on any project.
storage?.get("overleaf:zoom").then((r: Record<string, unknown>) => {
  const z = r["overleaf:zoom"];
  if (z === "width" || z === "page" || typeof z === "number") zoom = z;
});

// Load the engine while the project downloads. Opened only to improve some text, it isn't needed.
if (location.hash !== "#writing") void start().catch(() => {});
tell({ type: "ready" });
if (!storage) tellLive();
storage?.get("overleaf:live").then((r: Record<string, unknown>) => {
  liveBox.checked = r["overleaf:live"] !== false;
  tellLive();
});
