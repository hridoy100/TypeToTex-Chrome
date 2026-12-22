// Typed layer over the backend commands. In the extension they run in the
// browser (src/lib/browser/backend.ts): files through the File System Access
// API, builds with TeX compiled to WebAssembly. Outside the extension
// (npm run dev in a plain tab, without folder access) a small in-memory demo
// project stands in, so the interface can be developed and screenshotted.
import type { SoundEvents, SoundTones } from "./soundOptions";
import { demoBackend } from "./demo";
import { browserBackend, onProjectChanged as onBrowserProjectChanged } from "./browser/backend";
import { remember, stash } from "./browser/handles";

export interface Entry {
  name: string;
  path: string;
  isDir: boolean;
  children?: Entry[];
}

export interface ProjectConfig {
  mainFile: string | null;
  engine: Engine | null;
}

export interface OpenedProject {
  root: string;
  name: string;
  tree: Entry[];
  config: ProjectConfig;
}

export interface ToolchainStatus {
  distribution: string | null;
  tools: Array<{ name: string; purpose: string; required: boolean; path: string | null }>;
  ready: boolean;
  os: "windows" | "macos" | "linux" | "";
}

export interface TemplateInfo {
  id: string;
  name: string;
  description: string;
}

export interface Settings {
  recentProjects: string[];
  theme: "system" | "light" | "white" | "dark";
  editorFontSize: number;
  wordWrap: boolean;
  /** Join lines broken mid-sentence in pasted text. */
  tidyPaste: boolean;
  /** Give images added to the project a PDF version. */
  imagesToPdf: boolean;
  /** List words while writing, and show how a common phrase goes on. */
  wordHints: boolean;
  compileOnSave: boolean;
  /** What the Compile button runs: full, fast, draft or part (current file only). */
  compileMode: "full" | "fast" | "draft" | "part";
  /** Editor colour theme id; "typetotex" follows the app's light or dark look. */
  editorTheme: string;
  /** How the editor and PDF are arranged. */
  layout: "side" | "stacked" | "editor" | "pdf";
  /** Share of the work area given to the editor when split (0.15 to 0.85). */
  split: number;
  /** In the dark theme: dark PDF pages (true) or white ones (false). */
  pdfDark: boolean;
  /** The language model behind AI Fix. */
  ai: AiSettings;
  /** Play a keyboard sound for each key typed in the editor. */
  soundTyping: boolean;
  /** Which keyboard typing sounds like: an id from KEYBOARDS in keyboards.ts. */
  soundKeyboard: string;
  /** A chime when a compile works. */
  soundSuccess: boolean;
  /** A soft tone when a compile has errors. */
  soundError: boolean;
  /** A sparkle for every 100 words written in a session. */
  soundMilestones: boolean;
  /** Volume for every sound, 0 to 1. */
  soundVolume: number;
  soundWordGoal: number;
  soundEvents: SoundEvents;
  soundTones: SoundTones;
}

export { DEFAULT_AI, type AiProvider, type AiSettings } from "./ai/settings";
import type { AiSettings } from "./ai/settings";

export type Engine = "pdflatex" | "xelatex" | "lualatex";

export interface Diagnostic {
  severity: "error" | "warning" | "info";
  file: string | null;
  line: number | null;
  message: string;
}

export interface BuildOutcome {
  ok: boolean;
  engine: Engine;
  pdf: string | null;
  diagnostics: Diagnostic[];
  log: string;
  durationMs: number;
  cancelled: boolean;
  mode: "full" | "fast" | "draft" | "part";
  /** For a "part" build, the file that was typeset. */
  part?: string | null;
}

export interface PdfSpot { page: number; x: number; y: number; width: number; height: number }
export interface SourceSpot { file: string; line: number }
export interface ProjectIndex {
  labels: Array<{ key: string; file: string; line: number }>;
  citations: Array<{ key: string; title: string | null }>;
  macros: Array<{ name: string; args: number; file: string }>;
  environments: string[];
  /** Packages and classes loaded anywhere in the project. */
  packages: string[];
}

export interface GitHubLink {
  owner: string;
  repo: string;
  branch: string;
  commit?: string | null;
  syncedAt?: number | null;
}
export interface GitHubStatus {
  login: string | null;
  /** True when this build can sign in through the browser (OAuth device flow). */
  deviceFlow: boolean;
  link: GitHubLink | null;
}
export interface DeviceCode { deviceCode: string; userCode: string; verificationUri: string; interval: number; expiresIn: number }
export interface RepoInfo { owner: string; name: string; fullName: string; private: boolean; defaultBranch: string; htmlUrl: string }
export interface SyncReport {
  uploaded: string[];
  downloaded: string[];
  deletedRemote: string[];
  deletedLocal: string[];
  /** Files changed on both sides; GitHub's copy was saved beside yours. */
  conflicts: string[];
  commit: string | null;
}

/** True inside the TypeToTeX Chrome extension's page. */
export const inExtension = typeof window !== "undefined" && location.protocol === "chrome-extension:";

/** Folder access works in the extension page and in Chromium tabs on localhost. */
const hasFolderAccess = typeof window !== "undefined" && "showDirectoryPicker" in window && (inExtension || !new URLSearchParams(location.search).has("demo"));

/** True when real files and TeX are there (not the in-memory demo). */
export const hasBackend = hasFolderAccess;

function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  return hasFolderAccess ? browserBackend<T>(cmd, args ?? {}) : demoBackend<T>(cmd, args ?? {});
}

/** Files changed on disk outside TypeToTeX. Returns a function that stops listening. */
export function onProjectChanged(fn: (paths: string[]) => void): () => void {
  return hasFolderAccess ? onBrowserProjectChanged(fn) : () => {};
}

export const api = {
  openProject: (path: string) => call<OpenedProject>("open_project", { path }),
  projectTree: () => call<Entry[]>("project_tree"),
  readFile: (path: string) => call<string>("read_file", { path }),
  writeFile: (path: string, contents: string) => call<void>("write_file", { path, contents }),
  writeBinary: (path: string, contents: Blob) => call<void>("write_file", { path, contents }),
  createEntry: (path: string, isDir: boolean) => call<void>("create_entry", { path, isDir }),
  renameEntry: (from: string, to: string) => call<void>("rename_entry", { from, to }),
  deleteEntry: (path: string) => call<void>("delete_entry", { path }),
  readBinary: async (path: string) => new Uint8Array(await call<ArrayBuffer>("read_binary", { path })),
  compile: (mainFile: string, engine: Engine | null = null, mode = "full", file: string | null = null) => call<BuildOutcome>("compile", { mainFile, engine, mode, file }),
  /** Typeset once with files replaced in memory; nothing is written. Returns TeX's problems. */
  checkFix: (mainFile: string, engine: Engine | null, overrides: Record<string, string | Uint8Array>) => call<Diagnostic[]>("check_fix", { mainFile, engine, overrides }),
  /** Typeset a document made up in memory in place of the main one; nothing is written. */
  typeset: (mainFile: string, engine: Engine | null, document: string) => call<{ pdf: Uint8Array | null; log: string }>("typeset", { mainFile, engine, document }),
  cleanBuild: () => call<void>("clean_build"),
  importFiles: (sources: string[], destDir: string) => call<string[]>("import_files", { sources, destDir }),
  cancelCompile: () => call<void>("cancel_compile"),
  syncToPdf: (mainFile: string, file: string, line: number, pdf: string | null = null) => call<PdfSpot | null>("sync_to_pdf", { mainFile, file, line, pdf }),
  syncToSource: (mainFile: string, page: number, x: number, y: number, pdf: string | null = null) => call<SourceSpot | null>("sync_to_source", { mainFile, page, x, y, pdf }),
  projectIndex: () => call<ProjectIndex>("project_index"),
  saveProjectConfig: (config: ProjectConfig) => call<void>("save_project_config", { config }),
  toolchainStatus: () => call<ToolchainStatus>("toolchain_status"),
  listTemplates: () => call<TemplateInfo[]>("list_templates"),
  createProject: (parent: string, name: string, template: string) => call<string>("create_project", { parent, name, template }),
  getSettings: () => call<Settings>("get_settings"),
  saveSettings: (settings: Settings) => call<void>("save_settings", { settings }),
  githubStatus: () => call<GitHubStatus>("github_status"),
  githubStartLogin: () => call<DeviceCode>("github_start_login"),
  githubFinishLogin: (c: DeviceCode) => call<string>("github_finish_login", { deviceCode: c.deviceCode, interval: c.interval, expiresIn: c.expiresIn }),
  githubUseToken: (token: string) => call<string>("github_use_token", { token }),
  githubSignOut: () => call<void>("github_sign_out"),
  githubRepos: () => call<RepoInfo[]>("github_repos"),
  githubCreateRepo: (name: string, isPrivate: boolean) => call<RepoInfo>("github_create_repo", { name, private: isPrivate }),
  githubLink: (owner: string, repo: string, branch: string) => call<GitHubLink>("github_link", { owner, repo, branch }),
  githubUnlink: () => call<void>("github_unlink"),
  githubSync: () => call<SyncReport>("github_sync"),
};

type Picker = (o?: Record<string, unknown>) => Promise<any>;
const picker = (name: "showDirectoryPicker" | "showOpenFilePicker"): Picker => (window as unknown as Record<string, Picker>)[name].bind(window);
const cancelled = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

/** Ask the user for a folder. Returns its root string, or null if they cancel. */
export async function pickFolder(_title = "Open a LaTeX project folder"): Promise<string | null> {
  if (!hasFolderAccess) return "/demo/thesis";
  try {
    const handle: FileSystemDirectoryHandle = await picker("showDirectoryPicker")({ id: "typetotex-project", mode: "readwrite" });
    return remember(handle);
  } catch (e) {
    if (cancelled(e)) return null;
    throw e;
  }
}

/** Ask the user for files, or a folder when `folders` is true, to copy into the project. */
export async function pickUploads(folders: boolean): Promise<string[]> {
  if (!hasFolderAccess) return [];
  try {
    const picked: FileSystemHandle[] = folders
      ? [await picker("showDirectoryPicker")({ id: "typetotex-upload", mode: "read" })]
      : await picker("showOpenFilePicker")({ id: "typetotex-upload", multiple: true });
    return stash(picked);
  } catch (e) {
    if (cancelled(e)) return [];
    throw e;
  }
}

/** Files and folders dropped from the computer, ready for importFiles. Call it in the drop handler itself. */
export async function droppedUploads(items: DataTransferItemList): Promise<string[]> {
  // getAsFileSystemHandle has to be called before the handler awaits anything.
  const pending = [...items]
    .filter((i) => i.kind === "file")
    .map((i) => (i as DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> }).getAsFileSystemHandle?.());
  const handles = (await Promise.all(pending)).filter((h): h is FileSystemHandle => !!h);
  return stash(handles);
}

/** Open a web page in a new tab. */
export async function openExternal(url: string) {
  window.open(url, "_blank", "noopener");
}

export async function confirmAction(message: string): Promise<boolean> {
  return window.confirm(message);
}
