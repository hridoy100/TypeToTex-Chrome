// App state shared by every component, using Svelte 5 runes.
import { api, DEFAULT_AI, type GitHubStatus, type SyncReport, type BuildOutcome, type Engine, type Entry, type OpenedProject, type PdfSpot, type ProjectIndex, type Settings } from "./api";
import { isEditable, isWithin, movedPath, viewKind } from "./paths";
import { clampSplit, isLayout } from "./layout";
import { effectiveMode, isCompileMode, type CompileMode } from "./compileModes";
import { enabled, loadSoundEvents, wordSound, type SoundEvent } from "./soundOptions";
import { keySound, play, playEvent, setKeyboard, setVolume, WordCounter } from "./sounds";
import { keyboardById } from "./keyboards";

interface Buffer {
  text: string;
  saved: string;
}

export type Notice = { id: number; kind: "info" | "error"; text: string };

class AppStore {
  project = $state<OpenedProject | null>(null);
  tree = $state<Entry[]>([]);
  active = $state<string | null>(null);
  openPaths = $state<string[]>([]);
  buffers = $state<Record<string, Buffer>>({});
  settings = $state<Settings>({ recentProjects: [], theme: "white", editorFontSize: 14, wordWrap: true, tidyPaste: true, imagesToPdf: false, wordHints: true, compileOnSave: true, compileMode: "full", editorTheme: "typetotex", layout: "side", split: 0.5, pdfDark: true, soundTyping: false, soundKeyboard: "clicky", soundSuccess: false, soundError: false, soundMilestones: false, soundWordGoal: 2000, soundVolume: 0.6, soundEvents: {}, soundTones: {}, ai: DEFAULT_AI });
  /** The document that gets compiled (the one with \documentclass). */
  mainFile = $state<string | null>(null);
  /** Engine chosen for this project; null follows % !TeX program, else pdfLaTeX. */
  engine = $state<Engine | null>(null);
  /** Set when a compile fails because TeX is missing, to offer the setup guide. */
  texMissing = $state(false);
  building = $state(false);
  outcome = $state<BuildOutcome | null>(null);
  /** Latest PDF bytes; replaced (not mutated) on every successful build. */
  pdf = $state.raw<Uint8Array | null>(null);
  /** Ask the editor to show a line; `seq` makes repeated requests for the same line fire. */
  reveal = $state<{ path: string; line: number; seq: number } | null>(null);
  private revealSeq = 0;
  /** Where the PDF viewer should scroll and flash after a source-to-PDF jump. */
  pdfTarget = $state<(PdfSpot & { seq: number }) | null>(null);
  index = $state.raw<ProjectIndex>({ labels: [], citations: [], macros: [], environments: [], packages: [] });
  /** The editor's cursor line, kept up to date for SyncTeX and the outline. */
  cursorLine = $state(1);
  /** The editor's main selection, as offsets with \n line breaks. */
  selection = $state.raw({ from: 0, to: 0 });
  private rebuildQueued = false;
  private queuedMode: CompileMode | undefined;
  /** Bumped when an open file is reloaded from disk, so the editor can show the new text. */
  diskReload = $state<{ path: string; seq: number } | null>(null);
  notices = $state<Notice[]>([]);
  private noticeId = 0;
  /** GitHub account and the open project's repository link. */
  github = $state<GitHubStatus>({ login: null, deviceFlow: false, link: null });
  syncing = $state(false);

  isDirty = (path: string) => {
    const b = this.buffers[path];
    return !!b && b.text !== b.saved;
  };

  get anyDirty() {
    return this.openPaths.some(this.isDirty);
  }

  notify(text: string, kind: Notice["kind"] = "info") {
    const id = ++this.noticeId;
    this.notices.push({ id, kind, text });
    setTimeout(() => (this.notices = this.notices.filter((n) => n.id !== id)), kind === "error" ? 6000 : 3000);
  }

  private async attempt<T>(work: () => Promise<T>): Promise<T | undefined> {
    try {
      return await work();
    } catch (e) {
      this.notify(String(e), "error");
      return undefined;
    }
  }

  async loadSettings() {
    const s = await this.attempt(() => api.getSettings());
    if (s) {
      const old = s as Settings & { quickCompile?: boolean };
      const compileMode = isCompileMode(s.compileMode) ? s.compileMode : old.quickCompile ? "draft" : "full";
      this.settings = { ...s, compileMode, layout: isLayout(s.layout) ? s.layout : "side", split: clampSplit(s.split ?? 0.5), pdfDark: s.pdfDark ?? true, tidyPaste: s.tidyPaste ?? true, imagesToPdf: s.imagesToPdf ?? false, wordHints: s.wordHints ?? true,
        soundTyping: !!s.soundTyping, soundKeyboard: keyboardById(s.soundKeyboard ?? "").id, soundSuccess: !!s.soundSuccess, soundError: !!s.soundError, soundMilestones: !!s.soundMilestones,
        soundWordGoal: Number.isSafeInteger(s.soundWordGoal) && s.soundWordGoal > 0 ? s.soundWordGoal : 2000,
        soundEvents: loadSoundEvents(s.soundEvents, !!s.soundSuccess), soundTones: s.soundTones ?? {},
        soundVolume: typeof s.soundVolume === "number" ? Math.min(1, Math.max(0, s.soundVolume)) : 0.6,
        ai: { ...DEFAULT_AI, ...s.ai } };
      setVolume(this.settings.soundVolume);
      setKeyboard(this.settings.soundKeyboard);
    }
  }

  async updateSettings(patch: Partial<Settings>) {
    this.settings = { ...this.settings, ...patch };
    if (patch.soundVolume !== undefined) setVolume(patch.soundVolume);
    if (patch.soundKeyboard) setKeyboard(patch.soundKeyboard);
    await this.attempt(() => api.saveSettings($state.snapshot(this.settings)));
  }

  async openProject(path: string) {
    const opened = await this.attempt(() => api.openProject(path));
    if (!opened) return;
    this.project = opened;
    this.sound("open");
    this.tree = opened.tree;
    this.buffers = {};
    this.openPaths = [];
    this.active = null;
    this.outcome = null;
    this.lastBuildFailed = false;
    this.pdf = null;
    const configured = opened.config.mainFile;
    this.mainFile = configured && treeHas(opened.tree, configured) ? configured : findMainFile(opened.tree);
    this.engine = opened.config.engine;
    this.settings.recentProjects = [opened.root, ...this.settings.recentProjects.filter((p) => p !== opened.root)].slice(0, 12);
    this.refreshIndex();
    this.refreshGitHub();
    if (this.mainFile) {
      await this.openFile(this.mainFile);
      this.compile();
    }
  }

  async refreshGitHub() {
    const status = await this.attempt(() => api.githubStatus());
    if (status) this.github = status;
  }

  /** Two-way sync with the linked repository, then pick up any files that came down. */
  async syncGitHub() {
    if (this.syncing) return;
    if (this.anyDirty) await this.saveAll();
    this.syncing = true;
    try {
      const report = await this.attempt(() => api.githubSync());
      if (!report) return;
      this.notify(describeSync(report), report.conflicts.length ? "error" : "info");
      const touched = [...report.downloaded, ...report.deletedLocal, ...report.conflicts];
      if (touched.length) await this.onDiskChange(touched);
      else await this.refreshTree();
      await this.refreshGitHub();
    } finally {
      this.syncing = false;
    }
  }

  closeProject() {
    this.project = null;
    this.github = { ...this.github, link: null };
    this.mainFile = null;
    this.outcome = null;
    this.lastBuildFailed = false;
    this.pdf = null;
    this.tree = [];
    this.buffers = {};
    this.openPaths = [];
    this.active = null;
  }

  async refreshTree() {
    const tree = await this.attempt(() => api.projectTree());
    if (tree) this.tree = tree;
  }

  async openFile(path: string) {
    if (viewKind(path)) {
      // Images and PDFs open read-only in a viewer tab.
      if (!this.openPaths.includes(path)) this.openPaths.push(path);
      this.activateTab(path);
      return;
    }
    if (!isEditable(path)) {
      this.notify(`${path} can't be edited as text`);
      return;
    }
    if (!this.buffers[path]) {
      const text = await this.attempt(() => api.readFile(path));
      if (text === undefined) return;
      this.buffers[path] = { text, saved: text };
    }
    if (!this.openPaths.includes(path)) this.openPaths.push(path);
    this.activateTab(path);
  }

  activateTab(path: string) {
    if (this.active && this.active !== path) this.sound("switch");
    this.active = path;
  }

  closeFile(path: string) {
    const i = this.openPaths.indexOf(path);
    if (i < 0) return;
    this.openPaths.splice(i, 1);
    this.sound("close");
    delete this.buffers[path];
    if (this.active === path) this.active = this.openPaths[Math.min(i, this.openPaths.length - 1)] ?? null;
  }

  edit(path: string, text: string) {
    const b = this.buffers[path];
    if (b) b.text = text;
  }

  async save(path = this.active) {
    if (!path) return;
    const b = this.buffers[path];
    if (!b || b.text === b.saved) return;
    const text = b.text;
    const ok = await this.attempt(async () => (await api.writeFile(path, text), true));
    if (ok) b.saved = text;
    return !!ok;
  }

  /** Save from a user action; also compiles when that setting is on. */
  async saveAndMaybeCompile(path = this.active) {
    if (await this.save(path)) this.sound("save");
    this.refreshIndex();
    if (this.settings.compileOnSave) this.compile();
  }

  /** Compile the main document. `mode` overrides the compile-mode setting for this run. */
  async compile(mode: CompileMode = this.settings.compileMode) {
    if (!this.project) return;
    if (this.building) {
      // A compile is running; run once more when it finishes so the newest text is used.
      this.rebuildQueued = true;
      this.queuedMode = mode;
      return;
    }
    const main = this.mainFile ?? (this.active?.endsWith(".tex") ? this.active : null);
    if (!main) return this.notify("Open a .tex file to compile", "error");
    const run = effectiveMode(mode, this.active, main);
    if (mode === "part" && run.mode !== "part") this.notify("Open a chapter file to compile just that file. Compiling the whole document fast instead.");
    await this.saveAll();
    this.building = true;
    try {
      this.sound("start");
      let outcome: BuildOutcome | undefined;
      try {
        outcome = await api.compile(main, this.engine, run.mode, run.file);
        this.texMissing = false;
      } catch (e) {
        const text = String(e);
        if (text.includes("Install a TeX distribution")) this.texMissing = true;
        else this.notify(text, "error");
        return;
      }
      this.outcome = outcome;
      if (!outcome.cancelled) this.compileSound(outcome.ok);
      if (outcome.pdf && !outcome.cancelled) {
        const bytes = await this.attempt(() => api.readBinary(outcome.pdf!));
        if (bytes) {
          this.pdf = bytes;
          this.sound("paper");
        }
      }
    } finally {
      this.building = false;
    }
    if (this.rebuildQueued) {
      this.rebuildQueued = false;
      this.compile(this.queuedMode);
    }
  }

  private lastBuildFailed = false;
  private words = new WordCounter(1);

  sound(event: Exclude<SoundEvent, "typing">) {
    if (enabled(this.settings, event)) playEvent(event, this.settings.soundTones);
  }

  private compileSound(ok: boolean) {
    this.sound(!ok ? "error" : this.lastBuildFailed ? "fixed" : "success");
    this.lastBuildFailed = !ok;
  }

  /** Called for each key pressed in the editor: typing sounds and word milestones. */
  typed(e: KeyboardEvent) {
    const s = this.settings;
    if (s.soundTyping) {
      const kind = keySound(e);
      if (kind) play(kind, e.key.toLowerCase());
    }
    const reached = this.words.key(e);
    if (!reached) return;
    const event = wordSound(s, reached);
    if (event) {
      this.sound(event);
      this.notify(event === "goal" ? `Word goal reached! ${reached} words this session.` : `${reached} words written this session. Keep going!`);
    }
  }

  /** Delete all build output and compile everything again. */
  async recompileFromScratch() {
    if (this.building) this.cancelCompile();
    await this.attempt(() => api.cleanBuild());
    await this.compile("full");
  }

  /** Files changed on disk outside TypeToTeX: refresh the tree and reload open files. */
  async onDiskChange(changed: string[]) {
    await this.refreshTree();
    for (const path of this.openPaths) {
      if (!changed.some((c) => isWithin(path, c))) continue;
      if (viewKind(path)) {
        this.diskReload = { path, seq: ++this.revealSeq };
        continue;
      }
      const b = this.buffers[path];
      const text = await api.readFile(path).catch(() => null);
      if (text === null) continue; // deleted or unreadable; keep what's open
      if (!b || text === b.saved) continue;
      if (b.text !== b.saved) {
        this.notify(`${path} changed on disk. Your unsaved edits are kept; save to overwrite.`);
        b.saved = text;
        continue;
      }
      this.buffers[path] = { text, saved: text };
      this.diskReload = { path, seq: ++this.revealSeq };
    }
    if (changed.some((c) => c.endsWith(".tex") || c.endsWith(".bib"))) this.refreshIndex();
  }

  /** Copy files from elsewhere on disk into a project folder. */
  async importFiles(sources: string[], destDir: string) {
    const added = await this.attempt(() => api.importFiles(sources, destDir));
    if (!added) return;
    await this.refreshTree();
    let also = "";
    if (this.settings.imagesToPdf) {
      const images = this.filePaths().filter((f) => added.some((a) => f === a || f.startsWith(`${a}/`)));
      const { convertAdded } = await import("./pictures/converter.svelte");
      const { made, failed } = await convertAdded(images);
      if (made) also = made === 1 ? ", with a PDF version" : `, with ${made} PDF versions`;
      if (failed.length) this.notify(`${failed.join(", ")} couldn't be made into a PDF.`, "error");
    }
    this.notify((added.length === 1 ? `Added ${added[0]}` : `Added ${added.length} items to ${destDir || "the project"}`) + also);
  }

  /** Move a file or folder into another folder ("" is the project root). */
  async moveInto(path: string, destDir: string) {
    const name = path.slice(path.lastIndexOf("/") + 1);
    const to = destDir ? `${destDir}/${name}` : name;
    if (to === path || isWithin(destDir, path)) return;
    await this.rename(path, to);
  }

  cancelCompile() {
    this.rebuildQueued = false;
    api.cancelCompile();
  }

  /** Every file in the project, for path autocomplete. */
  filePaths(): string[] {
    const out: string[] = [];
    const walk = (entries: Entry[]) => entries.forEach((e) => (e.children ? walk(e.children) : out.push(e.path)));
    walk(this.tree);
    return out;
  }

  async refreshIndex() {
    const index = await api.projectIndex().catch(() => null);
    if (index) this.index = index;
  }

  /** Source to PDF: show where the given line ended up. */
  async syncToPdf(path = this.active, line = this.cursorLine) {
    if (!path || !this.mainFile || !this.pdf) return;
    const spot = await this.attempt(() => api.syncToPdf(this.mainFile!, path, line, this.outcome?.pdf ?? null));
    if (spot) {
      this.pdfTarget = { ...spot, seq: ++this.revealSeq };
      this.sound("sync");
    } else if (spot === null) this.notify("That line isn't in the PDF yet. Try compiling first.");
  }

  /** Bumped to ask the PDF viewer for the source of what it is showing. */
  viewToSourceAsk = $state(0);
  syncViewToSource() {
    this.viewToSourceAsk++;
  }

  /** PDF to source: open the file and line that produced this spot. */
  async syncToSource(page: number, x: number, y: number) {
    if (!this.mainFile) return;
    const spot = await this.attempt(() => api.syncToSource(this.mainFile!, page, x, y, this.outcome?.pdf ?? null));
    if (spot) {
      await this.revealLine(spot.file, spot.line);
      if (this.active === spot.file) this.sound("sync");
    }
  }

  private saveConfig() {
    this.attempt(() => api.saveProjectConfig({ mainFile: this.mainFile, engine: this.engine }));
  }

  /** Every .tex file in the project, for choosing the main document. */
  get texFiles(): string[] {
    const out: string[] = [];
    const walk = (entries: Entry[]) => { for (const e of entries) e.children ? walk(e.children) : e.name.endsWith(".tex") && out.push(e.path); };
    walk(this.tree);
    return out;
  }

  setMainFile(path: string) {
    this.mainFile = path;
    this.saveConfig();
    this.notify(`${path} is now the main document`);
  }

  setEngine(engine: Engine | null) {
    this.engine = engine;
    this.saveConfig();
  }

  /** The text of a file: the open buffer if there is one, else what's on disk. */
  async textOf(path: string): Promise<string> {
    return this.buffers[path]?.text ?? (await api.readFile(path));
  }

  /**
   * Put new text into files from a tool such as AI Fix, then save and compile.
   * Open editors take the change as an edit, so Undo brings the old text back.
   */
  async applyChanges(changes: Record<string, string>, show?: { path: string; line: number }) {
    // Open the file to show first, so its change arrives as an edit and Undo works.
    if (show) await this.openFile(show.path);
    for (const [path, text] of Object.entries(changes)) {
      const b = this.buffers[path];
      if (b) {
        b.text = text;
        this.diskReload = { path, seq: ++this.revealSeq };
        await this.save(path);
      } else {
        await this.attempt(() => api.writeFile(path, text));
      }
    }
    if (show) await this.revealLine(show.path, show.line);
    this.refreshIndex();
    await this.compile();
  }

  /** Bumped to ask the app to show the Settings sheet. */
  settingsAsk = $state(0);
  openSettings() {
    this.settingsAsk++;
  }

  async revealLine(path: string, line: number) {
    await this.openFile(path);
    if (this.active === path) this.reveal = { path, line, seq: ++this.revealSeq };
  }

  async saveAll(manual = false) {
    let saved = false;
    for (const p of this.openPaths) {
      if (await this.save(p)) saved = true;
    }
    if (manual && saved && !this.anyDirty) this.sound("save");
  }

  async create(path: string, isDir: boolean) {
    const ok = await this.attempt(async () => (await api.createEntry(path, isDir), true));
    if (!ok) return;
    await this.refreshTree();
    if (!isDir) await this.openFile(path);
  }

  async rename(from: string, to: string) {
    const ok = await this.attempt(async () => (await api.renameEntry(from, to), true));
    if (!ok) return;
    const buffers: Record<string, Buffer> = {};
    for (const [p, b] of Object.entries(this.buffers)) buffers[movedPath(p, from, to)] = b;
    this.buffers = buffers;
    this.openPaths = this.openPaths.map((p) => movedPath(p, from, to));
    if (this.active) this.active = movedPath(this.active, from, to);
    if (this.mainFile) this.mainFile = movedPath(this.mainFile, from, to);
    await this.refreshTree();
  }

  async remove(path: string) {
    const ok = await this.attempt(async () => (await api.deleteEntry(path), true));
    if (!ok) return;
    for (const p of this.openPaths.filter((p) => isWithin(p, path))) this.closeFile(p);
    await this.refreshTree();
  }
}

function treeHas(tree: Entry[], path: string): boolean {
  return tree.some((e) => e.path === path || (e.children ? treeHas(e.children, path) : false));
}

/** Pick the file to open first: main.tex if present, else the first top-level .tex file. */
export function describeSync(r: SyncReport): string {
  const sent = r.uploaded.length + r.deletedRemote.length;
  const got = r.downloaded.length + r.deletedLocal.length;
  const files = (n: number) => `${n} file${n === 1 ? "" : "s"}`;
  const parts: string[] = [];
  if (sent) parts.push(`sent ${files(sent)}`);
  if (got) parts.push(`received ${files(got)}`);
  let text = parts.length ? `Synced with GitHub: ${parts.join(", ")}.` : "Already up to date with GitHub.";
  if (r.conflicts.length) {
    text += ` ${files(r.conflicts.length)} changed on both sides; GitHub's version was saved next to yours as "(GitHub)".`;
  }
  return text;
}

export function findMainFile(tree: Entry[]): string | null {
  const top = tree.filter((e) => !e.isDir);
  const preferred = ["main.tex", "thesis.tex", "paper.tex", "report.tex"];
  for (const name of preferred) if (top.some((e) => e.name === name)) return name;
  return top.find((e) => e.name.endsWith(".tex"))?.path ?? null;
}

export const app = new AppStore();
