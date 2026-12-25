// AI Fix on Overleaf: a built-in rule first, then the language model. Every proposal is typeset
// once in memory before it's shown, and goes into Overleaf's editor only on Apply.
import type { Diagnostic } from "../lib/api";
import { modelStep, ruleFor, ruleStep, type FixJob } from "../lib/ai/engine";
import { applyProposal, fixable, missingFile, preambleInputs, type Proposal, type Verdict } from "../lib/ai/fix";
import { verdictText } from "../lib/ai/announce";
import { pickModel } from "../lib/ai/models";
import { lineChanges, type PassageChange } from "../lib/overleaf/edits";
import { actions, aiSettings, busy, button, el, openSettings, problem, readyModel, whyFailed } from "./model";

export interface FileChange {
  path: string;
  /** The file as it was, to know it from others. */
  text: string;
  changes: PassageChange[];
}

export interface FixHost {
  mainFile: () => string;
  files: () => string[];
  textOf: (path: string) => string | null;
  /** Every problem of the last build. */
  problems: () => Diagnostic[];
  checkBuild: (changes: Record<string, string>) => Promise<Diagnostic[]>;
  /** Change the files in Overleaf's editor. Resolves to why it couldn't, or "". */
  apply: (files: FileChange[]) => Promise<string>;
}

const running = new Set<AbortController>();

/** Stop every search, such as when the project is compiled again. */
export function stopFixes() {
  for (const control of running) control.abort();
  running.clear();
}

function jobFor(target: Diagnostic, host: FixHost): Omit<FixJob, "checkBuild"> {
  const mainFile = host.mainFile();
  const texts: Record<string, string> = {};
  // A preamble kept in its own file says which packages are loaded.
  for (const path of [mainFile, target.file, ...preambleInputs(host.textOf(mainFile) ?? "")]) {
    const text = path && !(path in texts) ? host.textOf(path) : null;
    if (path && text !== null) texts[path] = text;
  }
  return { target, mainFile, texts, files: host.files(), before: host.problems() };
}

/** Put a fix button on an error's row, where one can be looked for. The proposal goes under the row. */
export async function offerFix(d: Diagnostic, row: HTMLElement, host: FixHost) {
  if (!fixable(d)) return;
  const { enabled } = await aiSettings();
  // With the AI features off, only errors a built-in rule knows a change for.
  if (!enabled && !ruleFor(jobFor(d, host))) return;
  if (!row.isConnected) return;
  const name = enabled ? "AI Fix" : "Quick Fix";
  const open = button(name, () => start(false), "fix");
  // Not a click on the row as well, which opens the file.
  open.addEventListener("click", (e) => e.stopPropagation());
  open.title = "Look for a fix, and check it with TeX";
  const panel = el("div", "fix-panel");
  panel.setAttribute("role", "region");
  panel.setAttribute("aria-label", name);
  let control: AbortController | null = null;
  const dismiss = () => {
    control?.abort();
    panel.remove();
    open.hidden = false;
    open.focus({ preventScroll: true });
  };
  const closeButton = (text: string) => button(text, dismiss);

  function start(download: boolean) {
    control?.abort();
    const mine = (control = new AbortController());
    running.add(mine);
    open.hidden = true;
    row.after(panel);
    void find(mine.signal, download)
      .catch((e) => {
        if (!mine.signal.aborted) problem(panel, whyFailed(e), button("Try again", () => start(false)), closeButton("Close"));
      })
      .finally(() => running.delete(mine));
  }

  async function find(signal: AbortSignal, download: boolean) {
    let by = "";
    const say = { now: busy(panel, "Reading the error…", dismiss) };
    const job: FixJob = {
      ...jobFor(d, host),
      checkBuild: host.checkBuild,
      signal,
      onPhase: (phase, attempt) => say.now(phase === "checking" ? "Checking the fix with TeX…" : attempt > 1 ? `Trying another fix with ${by}…` : `Asking ${by}…`),
    };
    // 1. Errors with a sure answer, such as a missing package, need no model.
    const rule = await ruleStep(job);
    if (signal.aborted) return;
    if (rule) return propose(rule.proposal, rule.verdict, "Built-in rule", job);
    const wanted = missingFile(d);
    if (wanted) return problem(panel, `There's no file like ${wanted} in this project. Upload it to Overleaf, or correct its name in the document.`, closeButton("Close"));
    if (!enabled) return problem(panel, "The known fix for this error doesn't work here. With the AI features on, a language model on your computer can look for one.", openSettings(), closeButton("Close"));
    if (!d.file || !d.line) return problem(panel, "This error doesn't say where it is, so there's nothing to show the model.", closeButton("Close"));

    // 2. Ask the language model.
    const model = await readyModel(panel, { pick: pickModel, purpose: "AI Fix", download, signal, stop: dismiss, again: start, extra: () => [closeButton("Not now")] });
    if (!model || signal.aborted) return;
    by = model.name;
    say.now = busy(panel, `Asking ${by}…`, dismiss);
    const found = await modelStep(job, model);
    if (signal.aborted) return;
    if (found) propose(found.proposal, found.verdict, by, job);
    else problem(panel, "The model didn't come up with a usable change. Try again, or pick a larger model in TypeToTeX's settings.", button("Try again", () => start(false)), closeButton("Close"));
  }

  function propose(p: Proposal, verdict: Verdict, by: string, job: FixJob) {
    const said = el("p", `verdict ${verdict.kind}`, verdictText(verdict, false));
    said.setAttribute("role", "status");
    const diff = el("div", "diff");
    diff.setAttribute("role", "group");
    diff.setAttribute("aria-label", "Proposed change");
    const line = (kind: "add" | "del", mark: string, text: string) => {
      const row = el("div", kind);
      row.append(el("span", "n", mark), text || " ");
      diff.append(row);
    };
    const where = (text: string) => diff.append(el("div", "where-line", text));
    if (p.usePackage) {
      where(`${job.mainFile}, preamble`);
      line("add", "+", `\\usepackage{${p.usePackage}}`);
    }
    if (p.original.length || p.replacement.length) {
      where(`${p.file}, line ${p.start}${p.original.length > 1 ? `–${p.end}` : ""}`);
      p.original.forEach((l, i) => line("del", `${p.start + i} −`, l));
      p.replacement.forEach((l) => line("add", "+", l));
    }
    if (p.append?.length) {
      where(`${p.file}, at the end`);
      p.append.forEach((l) => line("add", "+", l));
    }
    const failed = el("div");
    const apply = button(verdict.kind === "fixed" ? "Apply" : "Apply anyway", async () => {
      const changes = applyProposal(p, job.mainFile, job.texts);
      if (!changes) return problem(failed, "This change no longer fits the file. Recompile, then try again.");
      apply.disabled = true;
      // The file with the error last, so it's the one left open.
      const files = Object.entries(changes)
        .map(([path, text]) => ({ path, text: job.texts[path], changes: lineChanges(job.texts[path], text) }))
        .filter((f) => f.changes.length)
        .sort((a, b) => Number(a.path === p.file) - Number(b.path === p.file));
      const why = await host.apply(files);
      if (!why) return;
      problem(failed, why);
      apply.disabled = false;
    }, "primary");
    const foot = actions(apply, ...(p.source === "rule" ? [] : [button("Try again", () => start(false))]), closeButton("Dismiss"), el("span", "by", by));
    panel.replaceChildren(said, ...(p.explanation ? [el("p", "", p.explanation)] : []), diff, failed, foot);
  }

  row.append(open);
}
