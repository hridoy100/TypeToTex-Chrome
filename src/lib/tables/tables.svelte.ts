// The Improve table dialog: works out the new table, typesets it alone to show it and
// measure its width, then typesets the whole document with it before it's applied.
import { api, type Diagnostic } from "../api";
import { app } from "../store.svelte";
import { newErrors } from "../newErrors";
import { croppedPage } from "../ai/images";
import { loadedPackages, preambleInputs } from "../ai/fix";
import {
  alignNumbers, content, describeFit, findTables, fitChoices, headerRows, isTwoColumn, packagesFor, plainText, replaceTable, sortProblem,
  write, type Fit, type Table,
} from "./table";
import {
  change, gridOf, join, move, numberProblem, sameData, sameWords, sorted, split, swap, swapProblem, wholeArea,
  type Area, type Edit, type Options,
} from "./arrange";
import { TOLERANCE, overflow, tableDocument, withPackages } from "./preview";

export interface Picture {
  url: string;
  /** Size on paper, in points. */
  width: number;
  /** How far it sticks out of the text, in points. */
  over: number;
}

type Check = { state: "checking" } | { state: "ok" } | { state: "errors"; errors: Diagnostic[] };

/** What the dialog's controls hold; `sort` is a column's index, or "". */
type Choices = Omit<Options, "sort"> & { fit: boolean; sort: string; descending: boolean };

const START: Choices = { across: "few", down: "none", titles: "keep", cells: "numbers", space: "keep", number: false, fit: true, sort: "", descending: false };

class Tables {
  isOpen = $state(false);
  path = "";
  /** The table as moved, joined and swapped so far. */
  table = $state.raw<Table | null>(null);
  /** The cells chosen in the grid. */
  area = $state.raw<Area | null>(null);
  /** Why the last move or join wasn't possible. */
  editProblem = $state("");
  /** Why the table can't be improved. */
  problem = $state("");
  options = $state<Choices>({ ...START });
  before = $state.raw<Picture | null>(null);
  after = $state.raw<Picture | null>(null);
  busy = $state("");
  /** What was done to fit the table, or why it couldn't be. */
  fitNote = $state("");
  text = $state("");
  original = $state("");
  check = $state.raw<Check | null>(null);
  added = $state.raw<string[]>([]);

  private first: Table | null = null;
  private undo = $state.raw<Array<{ table: Table; dropped: string[]; options: Choices }>>([]);
  private dropped: string[] = [];
  private source = "";
  private texts: Record<string, string> = {};
  private loaded: string[] = [];
  private changes: Record<string, string> | null = null;
  private seq = 0;

  get canAlign() {
    return !!this.table && write(alignNumbers(this.table)) !== write(this.table);
  }
  get numberProblem() {
    return this.table ? numberProblem(this.table) : "";
  }
  /** The table with its rows in the order chosen, as the grid shows it. */
  get arranged(): Table | null {
    return this.table && sorted(this.table, this.chosen);
  }
  get canUndo() {
    return this.undo.length > 0;
  }
  private get chosen(): Options {
    const { fit: _, sort, descending, ...rest } = this.options;
    return { ...rest, sort: sort === "" ? null : { column: Number(sort), descending } };
  }
  get sortProblem() {
    return this.table ? sortProblem(this.table) : "";
  }
  get swapProblem() {
    return this.table ? swapProblem(this.table) : "";
  }
  /** Names for the columns, from the header where there is one. */
  get columnNames(): string[] {
    const t = this.table;
    if (!t) return [];
    const head = t.rows[Math.max(0, headerRows(t) - 1)];
    const named = headerRows(t) > 0 && head.cells.length === t.columns.length;
    return t.columns.map((_, i) => (named && plainText(head.cells[i])) || `Column ${i + 1}`);
  }
  get cellCount() {
    return this.table?.rows.reduce((n, r) => n + r.cells.filter(content).length, 0) ?? 0;
  }
  get changed() {
    return this.text !== this.original;
  }

  /** Show the dialog for the table at a line. */
  async open(path: string, line: number) {
    const seq = ++this.seq;
    this.clear();
    this.path = path;
    this.isOpen = true;
    const main = app.mainFile;
    if (!main) {
      this.problem = "Choose a main document in Settings first.";
      return;
    }
    this.source = await app.textOf(path);
    const found = findTables(this.source).find((f) => f.line <= line && line <= f.endLine);
    if (seq !== this.seq) return;
    if (!found) {
      this.problem = "There's no table here. Put the cursor inside a tabular and try again.";
      return;
    }
    if (!found.table) {
      this.problem = `This table can't be improved automatically: ${found.problem}.`;
      return;
    }
    // Open files as they are in the editor, saved or not.
    this.texts = Object.fromEntries(Object.entries(app.buffers).map(([p, b]) => [p, b.text]));
    this.texts[main] ??= await app.textOf(main);
    this.loaded = loadedPackages(this.texts[main]);
    for (const p of preambleInputs(this.texts[main])) this.loaded.push(...loadedPackages(await app.textOf(p).catch(() => "")));
    if (seq !== this.seq) return;
    this.table = found.table;
    this.original = this.source.slice(found.table.from, found.table.to);
    if (this.loaded.includes("multirow")) found.table.multirow = true;
    this.first = this.table = found.table;
    this.options = { ...START, fit: !found.table.scaled };
    await this.update();
  }

  /** Choose cells in the grid, from the first one pressed to this one. */
  choose(from: { row: number; col: number }, to: { row: number; col: number }) {
    const t = this.arranged;
    this.editProblem = "";
    if (t) this.area = wholeArea(gridOf(t), { r1: from.row, c1: from.col, r2: to.row, c2: to.col });
  }

  move(by: "rows" | "columns", dir: 1 | -1) {
    this.edit((t, a) => move(t, a, by, dir));
  }
  join() {
    this.edit(join);
  }
  split() {
    this.edit(split);
  }

  private edit(work: (t: Table, a: Area) => Edit) {
    const t = this.arranged;
    if (!t || !this.area) return;
    const done = work(t, this.area);
    this.editProblem = done.problem;
    if (!done.table) return;
    // The order the rows were sorted in is now theirs.
    this.take(done.table, done.dropped, { ...this.options, sort: "" });
    this.area = done.area;
  }

  /** Rows become columns. */
  swap() {
    const t = this.arranged;
    if (!t || swapProblem(t)) return;
    // A swapped column mixes quantities (a rate, a time, a count), so there's nothing to line up.
    this.take(swap(t), [], { ...this.options, sort: "", cells: this.options.cells === "numbers" ? "keep" : this.options.cells });
    this.area = null;
  }

  private take(table: Table, dropped: string[], options: Choices) {
    this.undo = [...this.undo, { table: this.table!, dropped: this.dropped, options: { ...this.options } }];
    this.table = table;
    this.dropped = [...this.dropped, ...dropped];
    this.options = options;
    void this.update();
  }

  undoEdit() {
    const last = this.undo.at(-1);
    if (!last) return;
    this.undo = this.undo.slice(0, -1);
    this.table = last.table;
    this.dropped = last.dropped;
    this.options = last.options;
    this.area = null;
    this.editProblem = "";
    void this.update();
  }

  close() {
    this.seq++;
    this.isOpen = false;
    this.clear();
  }

  private clear() {
    for (const p of [this.before, this.after]) if (p) URL.revokeObjectURL(p.url);
    this.before = this.after = null;
    this.first = this.table = this.area = null;
    this.undo = [];
    this.dropped = [];
    this.editProblem = "";
    this.changes = null;
    this.check = null;
    this.problem = this.busy = this.fitNote = this.text = this.original = "";
    this.added = [];
  }

  /** Work the table out again with the options as they are now. */
  async update() {
    const t = this.table;
    const main = app.mainFile;
    if (!t || !main) return;
    const seq = ++this.seq;
    const current = () => seq === this.seq;
    this.changes = null;
    this.check = null;
    this.problem = "";
    try {
      if (!this.before) {
        this.busy = "Typesetting the table as it is…";
        const before = await this.typeset(main, this.first!, this.original, false);
        const picture = await draw(before);
        if (!current()) return void (picture && URL.revokeObjectURL(picture.url));
        this.before = picture;
      }
      const o = this.options;
      const chosen = this.chosen;
      const next = change(t, chosen);
      const nothing = t === this.first && !chosen.sort && !o.number && [o.across, o.down, o.titles, o.cells, o.space].every((x) => x === "keep");
      this.busy = "Typesetting the new table…";
      let fit: Fit | null = null;
      let text = nothing ? this.original : write(next);
      let set = await this.typeset(main, t, text, false);
      this.fitNote = "";
      if (o.fit && !t.scaled && set.over > TOLERANCE) {
        const twoColumn = isTwoColumn(this.texts[main]);
        let best = set.over;
        for (const choice of fitChoices(next, twoColumn)) {
          if (!current()) return;
          this.busy = `Trying to fit it: ${describeFit(choice).toLowerCase()}…`;
          const tried = write(next, choice);
          const result = await this.typeset(main, t, tried, !!choice.wide);
          if (!result.pdf || result.over >= best) continue;
          best = result.over;
          [fit, text, set] = [choice, tried, result];
          if (best <= TOLERANCE) break;
        }
        this.fitNote = !fit ? `It's still ${Math.round(set.over)} pt too wide, and nothing tried made it narrower.`
          : best <= TOLERANCE ? `${describeFit(fit)}.`
          : `${describeFit(fit)}. It's still ${Math.round(best)} pt too wide: try swapping rows and columns, or dividing it into two tables.`;
      }
      if (!current()) return;
      if (!sameData(t, text, chosen) || !sameWords(this.first!, t, this.dropped)) {
        this.problem = "The new table didn't keep every cell, so it was thrown away. Your document hasn't changed.";
        this.text = this.original;
        this.busy = "";
        return;
      }
      const picture = await draw(set);
      if (!current()) return void (picture && URL.revokeObjectURL(picture.url));
      if (this.after) URL.revokeObjectURL(this.after.url);
      this.after = picture;
      this.text = text;
      this.busy = "";
      if (this.changed) await this.checkAll(main, t, text, !!fit?.wide, current);
    } catch (e) {
      if (!current()) return;
      this.busy = "";
      const why = e instanceof Error ? e.message : String(e);
      this.problem = why === "cancelled" ? "The preview was stopped by another compile. Change an option to try again." : why;
    }
  }

  private async typeset(main: string, t: Table, text: string, wide: boolean): Promise<{ pdf: Uint8Array | null; over: number }> {
    const preamble = withPackages(this.texts[main], packagesFor(text), this.loaded);
    const document = preamble && tableDocument(preamble, t, text, wide);
    if (!document) throw new Error("The main document has no \\begin{document}, so the table can't be typeset.");
    const { pdf, log } = await api.typeset(main, app.engine, document);
    return { pdf, over: overflow(log) };
  }

  /** Typeset the whole document with the new table, looking for errors it didn't have. */
  private async checkAll(main: string, t: Table, text: string, wide: boolean, current: () => boolean) {
    this.check = { state: "checking" };
    const changes: Record<string, string> = { [this.path]: replaceTable(this.source, t, text, wide) };
    const base = changes[main] ?? this.texts[main];
    const loaded = withPackages(base, packagesFor(text), this.loaded);
    if (loaded === null) throw new Error("The packages this table needs couldn't be added to the main document.");
    if (loaded !== base) changes[main] = loaded;
    const after = await newErrors(main, this.texts, changes);
    if (!current()) return;
    this.added = packagesFor(text).filter((p) => loaded.includes(`\\usepackage{${p}}`) && !base.includes(`\\usepackage{${p}}`));
    this.changes = changes;
    this.check = after.length ? { state: "errors", errors: after } : { state: "ok" };
  }

  /** Put the new table into the source, save and compile. */
  async apply() {
    const { changes, path, source, table } = this;
    const main = app.mainFile;
    if (!changes || !table || !main || this.check?.state !== "ok") return;
    if ((await app.textOf(path)) !== source || (await app.textOf(main)) !== (path === main ? source : this.texts[main])) {
      this.problem = "The document changed while this was open. Close this and try again.";
      return;
    }
    const line = table.line + (path === main ? this.added.length : 0);
    this.close();
    await app.applyChanges(changes, { path, line });
  }
}

async function draw(set: { pdf: Uint8Array | null; over: number }): Promise<Picture | null> {
  const page = set.pdf && (await croppedPage(set.pdf));
  return page ? { url: URL.createObjectURL(page.image), width: page.width, over: set.over } : null;
}

export const tables = new Tables();
