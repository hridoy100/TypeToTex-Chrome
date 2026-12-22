// The Resize and Move to file dialogs: work out the change, typeset the document with it
// in memory, and put it in only when TeX reports nothing new.
import type { Diagnostic } from "../api";
import { app } from "../store.svelte";
import { newErrors } from "../newErrors";
import { addPackage, preambleInputs } from "../ai/fix";
import { loadedPackages } from "../editor/packageCompletion";
import {
  appendTo, boxProblem, cutOut, isIncluded, lineOf, movableParts, moveProblem, pathProblem, resize, resizeTarget, suggestPath,
  type Part, type Target,
} from "./blocks";

type Check = { state: "checking" } | { state: "ok" } | { state: "errors"; errors: Diagnostic[] };

/** Offsets come from the editor, which has \n line breaks. */
const lf = (text: string) => text.replace(/\r\n?/g, "\n");

/** What the two dialogs share: the texts they started from, and checking and applying a change. */
class Change {
  isOpen = $state(false);
  problem = $state("");
  check = $state.raw<Check | null>(null);
  path = "";
  protected source = "";
  protected main = "";
  protected texts: Record<string, string> = {};
  protected changes: Record<string, string> | null = null;
  protected seq = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  protected async start(path: string): Promise<boolean> {
    const seq = ++this.seq;
    this.check = null;
    this.changes = null;
    this.problem = "";
    this.path = path;
    this.isOpen = true;
    if (!app.mainFile) {
      this.problem = "Choose a main document in Settings first.";
      return false;
    }
    this.main = app.mainFile;
    // Open files as they are in the editor, saved or not.
    this.texts = Object.fromEntries(Object.entries(app.buffers).map(([p, b]) => [p, lf(b.text)]));
    this.texts[path] ??= lf(await app.textOf(path));
    this.texts[this.main] ??= lf(await app.textOf(this.main));
    this.source = this.texts[path];
    return seq === this.seq;
  }

  close() {
    this.seq++;
    clearTimeout(this.timer);
    this.isOpen = false;
    this.check = null;
    this.changes = null;
  }

  /** Check a change once the options rest for a moment. */
  protected checkSoon(changes: Record<string, string> | null) {
    const seq = ++this.seq;
    clearTimeout(this.timer);
    this.changes = changes;
    this.check = changes ? { state: "checking" } : null;
    if (!changes) return;
    this.timer = setTimeout(async () => {
      try {
        const errors = await newErrors(this.main, this.texts, changes);
        if (seq === this.seq) this.check = errors.length ? { state: "errors", errors } : { state: "ok" };
      } catch (e) {
        if (seq !== this.seq) return;
        const why = e instanceof Error ? e.message : String(e);
        this.check = null;
        this.problem = why === "cancelled" ? "The check was stopped by another compile. Change an option to try again." : why;
      }
    }, 350);
  }

  /** Put the change in, unless a file was edited meanwhile. */
  protected async put(line: number): Promise<boolean> {
    const { changes, path } = this;
    if (!changes || this.check?.state !== "ok") return false;
    for (const p of Object.keys(changes)) {
      if (p in this.texts && lf(await app.textOf(p)) !== this.texts[p]) {
        this.problem = "The document changed while this was open. Close this and try again.";
        return false;
      }
    }
    this.close();
    await app.applyChanges(changes, { path, line });
    return true;
  }
}

class Resizer extends Change {
  target = $state.raw<Target | null>(null);
  /** Share of the column width; null for its own size. */
  percent = $state<number | null>(100);
  text = $state("");
  addsGraphicx = $state(false);

  async open(path: string) {
    const selection = app.selection;
    this.target = null;
    this.text = "";
    if (!(await this.start(path))) return;
    const { target, problem } = resizeTarget(this.source, selection);
    this.problem = problem;
    if (!target) return;
    let inside = this.source.slice(target.from, target.to);
    const file = /^\\input\s*\{([^{}]+)\}$/.exec(inside)?.[1].trim();
    // An included file goes in a box only if what it holds can.
    if (file) inside = await app.textOf(/\.\w+$/.test(file) ? file : `${file}.tex`).then(lf, () => inside);
    this.problem = target.kind === "box" ? boxProblem(inside) : "";
    if (this.problem) return;
    this.target = target;
    await this.set(target.percent ?? 100);
  }

  async set(percent: number | null) {
    const t = this.target;
    if (!t) return;
    this.percent = percent;
    this.problem = "";
    const { source, at } = resize(this.source, t, percent);
    const tail = this.source.length - (t.box ?? t).to;
    this.text = source.slice(at, source.length - tail);
    if (source === this.source) return this.checkSoon(null);
    const changes: Record<string, string> = { [this.path]: source };
    this.addsGraphicx = false;
    if (this.text.startsWith("\\resizebox")) {
      const main = changes[this.main] ?? this.texts[this.main];
      const inputs = await Promise.all(preambleInputs(main).map((p) => app.textOf(p).catch(() => "")));
      const loaded = loadedPackages([main, ...inputs]);
      if (!["graphicx", "tikz", "pgfplots", "beamer"].some((p) => loaded.has(p))) {
        const added = addPackage(main, "graphicx");
        if (added) {
          changes[this.main] = added;
          this.addsGraphicx = true;
        }
      }
    }
    this.checkSoon(changes);
  }

  apply() {
    const t = this.target;
    if (t) return this.put(lineOf(this.source, (t.box ?? t).from) + (this.addsGraphicx && this.path === this.main ? 1 : 0));
  }
}

class Mover extends Change {
  parts = $state.raw<Part[]>([]);
  index = $state(0);
  toNew = $state(true);
  name = $state("");
  existing = $state("");
  /** Files it can be added to. */
  others = $state.raw<string[]>([]);
  /** What happens here, in words. */
  note = $state("");
  /** What's wrong with the chosen name or file. */
  nameProblem = $state("");
  text = $state("");
  private line = 1;

  async open(path: string) {
    const selection = app.selection;
    this.parts = [];
    this.note = this.nameProblem = this.text = "";
    if (!(await this.start(path))) return;
    const files = app.filePaths();
    // Every .tex file, to know which ones are read somewhere.
    await Promise.all(files.filter((p) => p.endsWith(".tex") && !(p in this.texts)).map(async (p) => {
      const text = await app.textOf(p).catch(() => null);
      if (text !== null) this.texts[p] = lf(text);
    }));
    if (!this.isOpen || this.path !== path) return;
    const parts = movableParts(this.source, selection).filter((p) => !moveProblem(this.source, p));
    if (!parts.length) {
      this.problem = selection.from === selection.to
        ? "Put the cursor in a figure, table, drawing or other environment, or select what to move."
        : "This can't be moved: \\documentclass and \\begin{document} have to stay in the main document.";
      return;
    }
    this.parts = parts;
    this.others = files.filter((p) => p.endsWith(".tex") && p !== path && p !== this.main && !/\\documentclass(?![A-Za-z])/.test(this.texts[p] ?? "")).sort();
    this.existing = this.others[0] ?? "";
    this.toNew = true;
    this.choose(0);
  }

  /** Choose which part to move, with a name to suit it. */
  choose(index: number) {
    this.index = index;
    const p = this.parts[index];
    this.name = suggestPath(this.source.slice(p.from, p.to), app.filePaths());
    this.update();
  }

  update() {
    const p = this.parts[this.index];
    if (!p) return;
    this.problem = this.nameProblem = this.note = "";
    const typed = this.name.trim();
    const target = this.toNew ? (/\.tex$/i.test(typed) ? typed : typed && `${typed}.tex`) : this.existing;
    if (this.toNew) {
      this.nameProblem = pathProblem(target);
      const same = app.filePaths().find((f) => f.toLowerCase() === target.toLowerCase());
      if (!this.nameProblem && same) this.nameProblem = `${same} exists already. Choose “A file you have” to add to it.`;
    } else if (!target) this.nameProblem = "There's no other .tex file to add it to.";
    if (this.nameProblem) {
      this.text = "";
      return this.checkSoon(null);
    }
    const included = !this.toNew && isIncluded(target, Object.values(this.texts));
    const cut = cutOut(this.source, p, included ? null : target.replace(/\.tex$/, ""));
    this.line = cut.line;
    this.text = cut.text;
    const had = this.toNew ? "" : (this.texts[target] ?? "");
    if (included) this.note = `Your document already reads ${target}, so it goes at the end of that file and prints there. Nothing is left here.`;
    else if (had.trim()) this.note = `Nothing reads ${target} yet. \\input{${target.replace(/\.tex$/, "")}} takes its place here and brings in all of that file.`;
    else this.note = `\\input{${target.replace(/\.tex$/, "")}} takes its place here.`;
    // The new file first, so the document never points to one that isn't there.
    this.checkSoon({ [target]: appendTo(had, cut.text), [this.path]: cut.source });
  }

  async apply() {
    if (await this.put(this.line)) await app.refreshTree();
  }
}

export const resizer = new Resizer();
export const mover = new Mover();
