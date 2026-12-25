// Improve writing on Overleaf: the selected text, or the paragraph at the cursor, with each
// proposed change marked beside Overleaf's editor. What's chosen goes into that editor.
import { pickWriter } from "../lib/ai/models";
import { passageChange, type PassageChange } from "../lib/overleaf/edits";
import { correct } from "../lib/writing/correct";
import { paragraphAt, pieces, wholeWords, type Edit, type Mode, type Piece } from "../lib/writing/writing";
import { busy, button, el, problem, readyModel, whyFailed } from "./model";

const MODES: Array<[Mode, string]> = [["grammar", "Fix grammar"], ["clearer", "Make it clearer"], ["shorter", "Shorten"]];

interface Found {
  edits: Array<Edit & { on: boolean }>;
  /** Why answers couldn't be used, one for each paragraph left with sure corrections only. */
  skipped: string[];
}

interface Host {
  /** Make the change in Overleaf's editor. Resolves to why it couldn't be made, or "". */
  apply: (change: PassageChange) => Promise<string>;
  /** The view was closed. */
  onclose: () => void;
}

export class WritingView {
  private source = "";
  private range: Piece = { from: 0, to: 0 };
  private mode: Mode = "grammar";
  private kept = new Map<Mode, Found>();
  private control: AbortController | null = null;
  private gate = el("div", "gate");
  private text = el("div", "text");
  private note = el("p", "note");
  private status = el("span", "status-line");
  private again = button("Ask again", () => this.reread());
  private applyButton = button("Apply", () => void this.apply(), "primary");
  private modeButtons: HTMLButtonElement[];

  constructor(readonly root: HTMLElement, private readonly host: Host) {
    root.setAttribute("aria-label", "Improve writing");
    const head = el("header");
    head.append(el("h2", "", "Improve writing"), button("Close", () => this.close()));
    const modes = el("div", "modes");
    modes.setAttribute("role", "group");
    modes.setAttribute("aria-label", "What to do");
    this.modeButtons = MODES.map(([mode, name]) => button(name, () => this.choose(mode)));
    modes.append(...this.modeButtons);
    this.status.setAttribute("role", "status");
    const foot = el("footer");
    foot.append(this.status, this.again, this.applyButton);
    root.append(head, modes, this.gate, this.text, this.note, foot);
    root.addEventListener("keydown", (e) => e.key === "Escape" && this.close());
  }

  get isOpen() {
    return !this.root.hidden;
  }

  /** Read what's selected in Overleaf's editor, or the paragraph at the cursor. */
  open({ text, from, to }: { text: string; from: number; to: number }) {
    this.reset();
    this.source = text;
    this.range = from < to ? wholeWords(text, { from, to }) : paragraphAt(text, from);
    if (from === to) {
      // Only its running text, not commands around it such as the preamble.
      const found = pieces(text, this.range.from, this.range.to);
      if (found.length) this.range = { from: found[0].from, to: found.at(-1)!.to };
    }
    this.root.hidden = false;
    void this.read(false);
  }

  /** Nothing can be read, and why. */
  fail(message: string) {
    this.reset();
    this.root.hidden = false;
    problem(this.gate, message);
    this.show();
  }

  close() {
    if (!this.isOpen) return;
    this.reset();
    this.root.hidden = true;
    this.host.onclose();
  }

  /** Stop, and forget the text. */
  reset() {
    this.control?.abort();
    this.control = null;
    this.kept.clear();
    this.source = "";
    this.range = { from: 0, to: 0 };
    this.gate.replaceChildren();
  }

  private choose(mode: Mode) {
    if (mode === this.mode && this.control) return;
    this.mode = mode;
    if (this.source && !this.kept.has(mode)) return void this.read(false);
    this.control?.abort();
    this.control = null;
    if (this.source) this.gate.replaceChildren();
    this.show();
  }

  private reread() {
    this.kept.delete(this.mode);
    void this.read(false);
  }

  private async read(download: boolean) {
    this.control?.abort();
    const control = (this.control = new AbortController());
    const { signal } = control;
    const { source, mode, range } = this;
    const stop = () => {
      control.abort();
      if (this.control === control) this.control = null;
      this.gate.replaceChildren();
      this.show();
    };
    this.gate.replaceChildren();
    this.show();
    const found: Found = { edits: [], skipped: [] };
    try {
      const work = pieces(source, range.from, range.to);
      if (!work.length) return problem(this.gate, "There's no running text here. In Overleaf's editor, select a sentence or put the cursor in a paragraph, then try again.");
      const model = await readyModel(this.gate, { pick: pickWriter, purpose: "Improving text", download, signal, stop, again: (d) => void this.read(d) });
      if (!model) return;
      const say = busy(this.gate, "", stop);
      for (const [i, piece] of work.entries()) {
        say(work.length > 1 ? `${model.name} is reading paragraph ${i + 1} of ${work.length}…` : `${model.name} is reading the text…`);
        const { edits, problem } = await correct(model, source, piece, mode, signal);
        if (signal.aborted) return;
        found.edits.push(...edits.map((e) => ({ ...e, on: true })));
        if (problem) found.skipped.push(problem);
        this.show(found);
      }
      this.kept.set(mode, found);
      this.gate.replaceChildren();
    } catch (e) {
      if (!signal.aborted) problem(this.gate, whyFailed(e), button("Try again", () => void this.read(false)));
    } finally {
      if (this.control === control) {
        this.control = null;
        this.show();
      }
    }
  }

  /** The text with its changes; `partial` while more is being read. */
  private show(partial?: Found) {
    this.modeButtons.forEach((b, i) => b.setAttribute("aria-pressed", String(MODES[i][0] === this.mode)));
    const done = this.kept.get(this.mode);
    const { edits, skipped } = done ?? partial ?? { edits: [], skipped: [] };
    const { source, range } = this;
    this.text.hidden = !source;
    const parts: Array<Node | string> = [];
    let at = range.from;
    for (const edit of edits) {
      parts.push(source.slice(at, edit.from), this.change(edit, source.slice(edit.from, edit.to)));
      at = edit.to;
    }
    parts.push(source.slice(at, range.to));
    this.text.replaceChildren(...parts);
    this.note.hidden = !skipped.length;
    this.note.textContent = `Some of the model's answer wasn't used: ${[...new Set(skipped)].join("; ")}.${edits.length ? " Other corrections are shown." : ""}`;
    this.again.hidden = !done;
    this.applyButton.hidden = !edits.length;
    this.count(done);
  }

  private count(found: Found | undefined) {
    const chosen = found?.edits.filter((e) => e.on).length ?? 0;
    const all = found?.edits.length ?? 0;
    this.applyButton.disabled = !chosen;
    this.status.textContent = !found ? "" : all ? `${chosen} of ${all} ${all === 1 ? "change" : "changes"} chosen. Click one to leave it out.` : found.skipped.length ? "" : "Nothing to change.";
  }

  private change(edit: Edit & { on: boolean }, old: string) {
    const b = button("", () => {
      edit.on = !edit.on;
      mark();
      this.count(this.kept.get(this.mode));
    }, "change");
    const mark = () => {
      b.classList.toggle("off", !edit.on);
      b.setAttribute("aria-pressed", String(edit.on));
      b.title = edit.on ? "Click to leave this out" : "Click to make this change";
    };
    if (old.trim()) b.append(el("del", "", old));
    if (edit.insert.trim()) b.append(el("ins", "", edit.insert));
    mark();
    return b;
  }

  private async apply() {
    const edits = this.kept.get(this.mode)?.edits.filter((e) => e.on).map(({ from, to, insert }) => ({ from, to, insert }));
    if (!edits?.length) return;
    const { source } = this;
    this.applyButton.disabled = true;
    const why = await this.host.apply(passageChange(source, this.range, edits));
    if (source !== this.source) return; // closed, or another text by now
    if (!why) return this.close();
    problem(this.gate, why);
    this.applyButton.disabled = false;
  }
}
