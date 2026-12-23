// The editor's backend inside Chrome. It answers the same commands the
// desktop app's Rust side did: files through the File System Access API,
// builds through TeX compiled to WebAssembly, settings in chrome.storage.
import type { BuildOutcome, Engine, OpenedProject, ProjectConfig, Settings, ToolchainStatus } from "../api";
import { DEFAULT_AI, upgradeAi } from "../ai/settings";
import { keptVisionModel } from "../ai/vision";
import { Compiler, OUT_DIR } from "./compiler";
import { ensurePermission, Workspace } from "./fs";
import { parseRoot, recall, remember, take } from "./handles";
import { buildIndex } from "./projectIndex";
import { forward, gunzip, inverse, parseSyncTex, type SyncTex } from "./synctex";
import { checkProjectName, listTemplates, templateFiles } from "./templates";

const CONFIG = `${OUT_DIR}/project.json`;
/** Files larger than this are skipped by the index; they are almost never hand-written sources. */
const MAX_INDEX_BYTES = 2 * 1024 * 1024;

export const DEFAULT_SETTINGS: Settings = {
  recentProjects: [],
  theme: "white",
  editorFontSize: 14,
  wordWrap: true,
  tidyPaste: true,
  imagesToPdf: false,
  wordHints: true,
  compileOnSave: true,
  compileMode: "full",
  editorTheme: "typetotex",
  layout: "side",
  split: 0.5,
  pdfDark: true,
  ai: DEFAULT_AI,
  soundTyping: false,
  soundKeyboard: "clicky",
  soundSuccess: false,
  soundError: false,
  soundMilestones: false,
  soundVolume: 0.6,
  soundWordGoal: 2000,
  soundEvents: {},
  soundTones: {},
};

// ---- Settings ---------------------------------------------------------

interface Storage { get(k: string): Promise<Record<string, unknown>>; set(v: Record<string, unknown>): Promise<void> }
const chromeStorage = (): Storage | undefined => (globalThis as { chrome?: { storage?: { local?: Storage } } }).chrome?.storage?.local;

async function loadSettings(): Promise<Settings> {
  const store = chromeStorage();
  const raw = store ? (await store.get("settings")).settings : JSON.parse(localStorage.getItem("typetotex.settings") ?? "null");
  const saved = (raw as Partial<Settings>) ?? {};
  const ai = upgradeAi(saved.ai);
  return { ...DEFAULT_SETTINGS, ...saved, ai: { ...ai, visionModel: await keptVisionModel(ai) } };
}

async function saveSettings(settings: Settings) {
  const store = chromeStorage();
  if (store) await store.set({ settings });
  else localStorage.setItem("typetotex.settings", JSON.stringify(settings));
}

// ---- The open project -------------------------------------------------

let current: { root: string; ws: Workspace } | null = null;
const compiler = new Compiler();

function ws(): Workspace {
  if (!current) throw "No project is open";
  return current.ws;
}

async function loadConfig(w: Workspace): Promise<ProjectConfig> {
  try {
    const c = JSON.parse(await w.read(CONFIG));
    return { mainFile: c.mainFile ?? null, engine: c.engine ?? null };
  } catch {
    return { mainFile: null, engine: null };
  }
}

async function openProject(root: string): Promise<OpenedProject> {
  const handle = await recall(root);
  if (!handle) throw "TypeToTeX no longer has this folder. Open it again with Open a project folder.";
  if (!(await ensurePermission(handle, true))) throw `TypeToTeX needs your permission to edit "${handle.name}". Open it again and choose Allow.`;
  const w = new Workspace(handle);
  if (current?.root !== root) compiler.forget(root);
  current = { root, ws: w };
  watcher.reset();
  compiler.warmUp();
  // Remembered here, as the desktop app did, so it survives a reload.
  const settings = await loadSettings();
  settings.recentProjects = [root, ...settings.recentProjects.filter((r) => r !== root)].slice(0, 12);
  await saveSettings(settings);
  return { root, name: parseRoot(root).name, tree: await w.tree(), config: await loadConfig(w) };
}

// ---- Outside changes --------------------------------------------------
// Chrome has no file watcher for picked folders, so look every few seconds
// while the tab is visible and report what changed.

type Listener = (paths: string[]) => void;
const watcher = {
  listeners: new Set<Listener>(),
  seen: null as Map<string, number> | null,
  timer: 0 as ReturnType<typeof setTimeout> | 0,
  busy: false,
  reset() {
    this.seen = null;
    this.schedule();
  },
  schedule() {
    clearTimeout(this.timer);
    if (this.listeners.size) this.timer = setTimeout(() => this.tick(), 2500);
  },
  async tick() {
    if (!current || this.busy || document.visibilityState !== "visible") return this.schedule();
    this.busy = true;
    try {
      const root = current.root;
      const { files } = await current.ws.files();
      const now = new Map<string, number>();
      for (const { path, handle } of files) {
        const f = await handle.getFile();
        now.set(path, f.lastModified * 1e3 + (f.size % 1000));
      }
      if (current?.root !== root) return;
      const before = this.seen;
      this.seen = now;
      if (!before) return;
      const changed = [...now].filter(([p, t]) => before.get(p) !== t).map(([p]) => p);
      for (const p of before.keys()) if (!now.has(p)) changed.push(p);
      // Our own saves show up here too; the editor ignores files whose text didn't change.
      if (changed.length) for (const fn of this.listeners) fn(changed);
    } catch {
      // The folder may be gone or permission withdrawn; try again later.
    } finally {
      this.busy = false;
      this.schedule();
    }
  },
};

export function onProjectChanged(fn: Listener): () => void {
  watcher.listeners.add(fn);
  watcher.schedule();
  return () => {
    watcher.listeners.delete(fn);
    if (!watcher.listeners.size) clearTimeout(watcher.timer);
  };
}

// ---- SyncTeX ----------------------------------------------------------

const syncCache = new Map<string, { bytes: Uint8Array; parsed: Promise<SyncTex> }>();

async function syncFor(pdf: string | null, mainFile: string): Promise<{ sync: SyncTex; dir: string } | null> {
  const root = current!.root;
  const pdfPath = pdf ?? `${OUT_DIR}/${mainFile.slice(mainFile.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "")}.pdf`;
  const fresh = compiler.synctex.get(`${root}\n${pdfPath}`);
  let bytes = fresh?.bytes;
  if (!bytes) bytes = await ws().readBytes(pdfPath.replace(/\.pdf$/, ".synctex.gz")).catch(() => undefined);
  if (!bytes) return null;
  const key = `${root}\n${pdfPath}`;
  let cached = syncCache.get(key);
  if (!cached || cached.bytes !== bytes) {
    cached = { bytes, parsed: gunzip(bytes).then(parseSyncTex) };
    syncCache.set(key, cached);
  }
  return { sync: await cached.parsed, dir: fresh?.projectDir ?? "/home/web_user/project_dir" };
}

// ---- Commands ---------------------------------------------------------

const TOOLCHAIN: ToolchainStatus = {
  distribution: "TeX Live 2023, built into TypeToTeX",
  ready: true,
  os: "",
  tools: [
    { name: "pdflatex", purpose: "Compiles documents (the default engine)", required: true, path: "built in" },
    { name: "xelatex", purpose: "Engine for system fonts and Unicode", required: false, path: "built in" },
    { name: "bibtex", purpose: "Bibliographies with natbib and classic styles (bibtex8)", required: false, path: "built in" },
    { name: "synctex", purpose: "Jumps between the source and the PDF", required: false, path: "built in" },
    { name: "lualatex", purpose: "Engine with Lua scripting (not available in the browser yet; XeLaTeX is used instead)", required: false, path: null },
    { name: "biber", purpose: "Bibliographies with biblatex's biber backend (use backend=bibtex instead)", required: false, path: null },
  ],
};

type Args = Record<string, any>;

export async function browserBackend<T>(cmd: string, a: Args): Promise<T> {
  return (await dispatch(cmd, a)) as T;
}

async function dispatch(cmd: string, a: Args): Promise<unknown> {
  switch (cmd) {
    case "open_project": return openProject(a.path);
    case "project_tree": return ws().tree();
    case "read_file": return ws().read(a.path);
    case "write_file": return ws().write(a.path, a.contents);
    case "read_binary": {
      const bytes = await ws().readBytes(a.path);
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    }
    case "create_entry": return ws().create(a.path, a.isDir);
    case "rename_entry": return ws().rename(a.from, a.to);
    case "delete_entry": return ws().delete(a.path);
    case "import_files": return ws().importHandles(take(a.sources), a.destDir);

    case "compile": return compiler.build(ws(), current!.root, a.mainFile, a.engine as Engine | null, (a.mode ?? "full") as BuildOutcome["mode"], a.file ?? null);
    case "check_fix": return compiler.check(ws(), current!.root, a.mainFile, a.engine as Engine | null, a.overrides);
    case "typeset": return compiler.typeset(ws(), current!.root, a.mainFile, a.engine as Engine | null, a.document);
    case "cancel_compile": return compiler.cancel();
    case "clean_build": {
      compiler.forget(current!.root);
      const w = ws();
      if (await w.exists(OUT_DIR)) {
        const out = await w.dir(OUT_DIR);
        for await (const name of out.keys()) if (name !== "project.json") await out.removeEntry(name, { recursive: true });
      }
      return;
    }

    case "sync_to_pdf": {
      const s = await syncFor(a.pdf, a.mainFile);
      return s ? forward(s.sync, s.dir, a.file, a.line) : null;
    }
    case "sync_to_source": {
      const s = await syncFor(a.pdf, a.mainFile);
      return s ? inverse(s.sync, s.dir, a.page, a.x, a.y) : null;
    }

    case "project_index": {
      const { files } = await ws().files();
      const texts = await Promise.all(
        files
          .filter((f) => f.path.endsWith(".tex") || f.path.endsWith(".bib"))
          .map(async ({ path, handle }) => {
            const file = await handle.getFile();
            return file.size > MAX_INDEX_BYTES ? null : { path, text: await file.text() };
          }),
      );
      return buildIndex(texts.filter((t): t is { path: string; text: string } => t !== null));
    }
    case "save_project_config": return ws().write(CONFIG, JSON.stringify(a.config, null, 2));

    case "toolchain_status": return TOOLCHAIN;
    case "list_templates": return listTemplates();
    case "create_project": {
      const problem = checkProjectName(a.name);
      if (problem) throw problem;
      const parent = await recall(a.parent);
      if (!parent || !(await ensurePermission(parent, true))) throw "Choose the folder to create the project in again";
      const name = a.name.trim();
      for await (const n of parent.keys()) if (n === name) throw `A folder called "${name}" is already there`;
      const dir = await parent.getDirectoryHandle(name, { create: true });
      const w = new Workspace(dir);
      for (const [path, contents] of templateFiles(a.template)) await w.write(path, contents);
      return remember(dir);
    }

    case "get_settings": return loadSettings();
    case "save_settings": return saveSettings(a.settings);

    // GitHub sync arrives in a later version of the extension.
    case "github_status": return { login: null, deviceFlow: false, link: null };
    case "github_start_login":
    case "github_finish_login":
    case "github_use_token":
    case "github_repos":
    case "github_create_repo":
    case "github_link":
    case "github_sync":
      throw "GitHub sync isn't available in the Chrome extension yet";
    case "github_sign_out":
    case "github_unlink":
      return;
  }
  throw `Unknown command: ${cmd}`;
}
