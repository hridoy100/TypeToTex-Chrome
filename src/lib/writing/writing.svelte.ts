// The "Improve writing" dialog: a model corrects the selected text or the paragraph at the
// cursor, and each change can be kept or left before it goes into the source.
import { app } from "../store.svelte";
import { pickWriter } from "../ai/models";
import { ModelRun } from "../ai/run.svelte";
import { correct } from "./correct";
import { applyEdits, paragraphAt, pieces, wholeWords, type Edit, type Mode, type Piece } from "./writing";

class Writing {
  isOpen = $state(false);
  mode = $state<Mode>("grammar");
  /** The changes proposed, and whether each is wanted. */
  edits = $state<Array<Edit & { on: boolean }>>([]);
  source = $state.raw("");
  range = $state.raw<Piece>({ from: 0, to: 0 });
  /** Pieces read so far, of how many. */
  done = $state(0);
  total = $state(0);
  finished = $state(false);
  /** Why answers couldn't be used, one for each piece left with sure corrections only. */
  skipped = $state<string[]>([]);
  problem = $state("");
  run = new ModelRun();
  private path = "";
  /** What was found for each kind of change, so going back to one shows it again. */
  private kept = new Map<Mode, { edits: Writing["edits"]; skipped: string[] }>();

  constructor() {
    this.run.onRetry((download) => void this.read(download));
  }

  /** The text with its changes, in order, for showing. */
  get parts(): Array<{ text: string; edit: null } | { text: string; edit: Edit & { on: boolean }; index: number }> {
    const out: Writing["parts"] = [];
    let at = this.range.from;
    this.edits.forEach((edit, index) => {
      if (edit.from > at) out.push({ text: this.source.slice(at, edit.from), edit: null });
      out.push({ text: this.source.slice(edit.from, edit.to), edit, index });
      at = edit.to;
    });
    if (at < this.range.to) out.push({ text: this.source.slice(at, this.range.to), edit: null });
    return out;
  }
  get chosen() {
    return this.edits.filter((e) => e.on).length;
  }

  async open(path: string) {
    this.close();
    this.kept.clear();
    this.isOpen = true;
    this.path = path;
    const { from, to } = app.selection;
    this.source = await app.textOf(path);
    this.range = from < to ? wholeWords(this.source, { from, to }) : paragraphAt(this.source, from);
    if (from === to) {
      // Only its running text, not commands around it such as the preamble.
      const text = pieces(this.source, this.range.from, this.range.to);
      if (text.length) this.range = { from: text[0].from, to: text.at(-1)!.to };
    }
    await this.read(false);
  }

  async choose(mode: Mode) {
    if (mode === this.mode && this.run.busy) return;
    if (this.finished) this.kept.set(this.mode, { edits: $state.snapshot(this.edits), skipped: $state.snapshot(this.skipped) });
    this.mode = mode;
    const before = this.kept.get(mode);
    if (!before) return this.read(false);
    this.run.stop();
    this.edits = before.edits;
    this.skipped = before.skipped;
    this.problem = "";
    this.finished = true;
  }

  /** Ask for this kind of change once more. */
  async again() {
    this.kept.delete(this.mode);
    await this.read(false);
  }

  private async read(download: boolean) {
    this.edits = [];
    this.finished = false;
    this.problem = "";
    this.done = 0;
    this.skipped = [];
    const work = pieces(this.source, this.range.from, this.range.to);
    this.total = work.length;
    if (!work.length) {
      this.run.stop();
      this.problem = "There's no running text here. Select a sentence or put the cursor in a paragraph.";
      return;
    }
    const { source, mode } = this;
    const finished = await this.run.use(pickWriter, async (model, signal) => {
      for (const piece of work) {
        const { edits, problem } = await correct(model, source, piece, mode, signal);
        if (signal.aborted) return false;
        this.edits.push(...edits.map((e) => ({ ...e, on: true })));
        if (problem) this.skipped.push(problem);
        this.done++;
      }
      return true;
    }, download);
    if (finished) this.finished = true;
  }

  toggle(index: number) {
    this.edits[index].on = !this.edits[index].on;
  }

  async apply() {
    const { path, source } = this;
    if ((await app.textOf(path)) !== source) {
      this.problem = "The document changed while this was open. Close this and try again.";
      return;
    }
    const edits = this.edits.filter((e) => e.on).map((e) => ({ from: e.from, to: e.to, insert: e.insert }));
    const line = source.slice(0, edits[0]?.from ?? 0).split("\n").length;
    this.close();
    if (edits.length) await app.applyChanges({ [path]: applyEdits(source, edits) }, { path, line });
  }

  close() {
    this.run.stop();
    this.isOpen = false;
    this.edits = [];
    this.problem = "";
    this.finished = false;
  }
}

export const writing = new Writing();
