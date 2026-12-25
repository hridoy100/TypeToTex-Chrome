// Live preview: the PDF follows the typing. One quick TeX run after another works on
// the editor's own text, always the newest. Half-typed LaTeX is usually broken for a moment, so an error new to
// the document doesn't touch the PDF: the change that caused it is left out and the rest is
// shown. The error itself is reported only once the typing has stopped.
import type { Diagnostic } from "../lib/api";
import { holdBack } from "../lib/overleaf/edits";

export interface Typed {
  path: string;
  text: string;
  line: number;
}

export interface Run<R> {
  result: R;
  hasPdf: boolean;
  problems: Diagnostic[];
  /** References moved: once more would settle them. */
  rerun: boolean;
}

export interface LiveHost<R> {
  /** Typeset with this text in the file; null when it was overtaken by a full compile. */
  run: (typed: Typed) => Promise<Run<R> | null>;
  /** Show the PDF. `typed.text` is what it was made from. */
  show: (run: Run<R>, typed: Typed) => Promise<void>;
  /** The state in words, and the problems to list; null leaves the list as it is. */
  report: (state: "current" | "typing" | "error", problems: Diagnostic[] | null, line: number | null) => void;
}

/** How long the typing has to rest before an error is reported, in ms. */
export const SETTLED = 2000;
const RERUNS = 2;

const kind = (d: Diagnostic) => `${d.file ?? ""}\n${d.message.replace(/\s*\(near ".*"\)\s*$/, "")}`;
const errorsOf = (list: Diagnostic[]) => list.filter((d) => d.severity === "error");

/** Errors there weren't before, wherever the old ones have moved to. */
export function newErrors(before: Diagnostic[], after: Diagnostic[]): Diagnostic[] {
  const left = new Map<string, number>();
  for (const d of errorsOf(before)) left.set(kind(d), (left.get(kind(d)) ?? 0) + 1);
  return errorsOf(after).filter((d) => {
    const n = left.get(kind(d)) ?? 0;
    left.set(kind(d), n - 1);
    return n <= 0;
  });
}

export class Live<R> {
  /** The texts the shown PDF was made from, and the problems it came with. */
  private good = new Map<string, string>();
  private known: Diagnostic[] = [];
  private next: Typed | null = null;
  private running = false;
  private typedAt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Bumped when a full compile takes over. */
  private turn = 0;

  constructor(private readonly host: LiveHost<R>) {}

  /** A full compile was shown: what's typed from here on is compared with it. */
  reset(texts: Map<string, string>, problems: Diagnostic[]) {
    this.stop();
    this.good = new Map(texts);
    this.known = problems;
  }

  stop() {
    this.turn++;
    this.next = null;
    clearTimeout(this.timer);
  }

  /** The editor's text changed. */
  type(typed: Typed) {
    clearTimeout(this.timer);
    this.typedAt = Date.now();
    this.next = typed;
    void this.work();
  }

  private async work() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.next) {
        const typed = this.next;
        this.next = null;
        await this.update(typed);
      }
    } finally {
      this.running = false;
    }
  }

  private async update(typed: Typed) {
    const { turn } = this;
    const overtaken = () => turn !== this.turn;
    let run = await this.host.run(typed);
    if (!run || overtaken()) return;
    const fresh = newErrors(this.known, run.problems);
    if (run.hasPdf && !fresh.length) {
      await this.accept(run, typed);
      if (overtaken()) return;
      this.host.report("current", run.problems, null);
      for (let i = 0; i < RERUNS && run.rerun && !this.next; i++) {
        run = await this.host.run(typed);
        if (!run || overtaken() || !run.hasPdf || newErrors(this.known, run.problems).length) return;
        await this.accept(run, typed);
        if (!overtaken()) this.host.report("current", run.problems, null);
      }
      return;
    }

    const first = fresh[0];
    const line = first?.file === typed.path ? first.line : null;
    this.host.report("typing", null, line ?? typed.line);
    // Newer text is waiting: that may be fine already.
    if (this.next) return;
    const { problems } = run;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => !overtaken() && this.host.report("error", problems, line), Math.max(0, SETTLED - (Date.now() - this.typedAt)));
    const good = this.good.get(typed.path);
    if (good === undefined) return;
    const held = holdBack(good, typed.text, line, typed.line);
    if (held === good || held === typed.text) return;
    const rest = await this.host.run({ ...typed, text: held });
    if (!rest || overtaken() || !rest.hasPdf || newErrors(this.known, rest.problems).length) return;
    await this.accept(rest, { ...typed, text: held });
  }

  private async accept(run: Run<R>, typed: Typed) {
    this.good.set(typed.path, typed.text);
    this.known = run.problems;
    await this.host.show(run, typed);
  }
}
