// Runs AI Fix for one compile error at a time and keeps each one's progress
// for the problems list: a built-in rule first, then the language model, and
// every proposal is typeset once in memory to check it before it's offered.
import { api, type Diagnostic } from "../api";
import { app } from "../store.svelte";
import {
  AFTER, BEFORE, SYSTEM_PROMPT, applyProposal, excerpt, fixable, judge, lineShift, loadedPackages,
  parseReply, proposalFromReply, ruleFix, userPrompt, type Proposal, type Verdict,
} from "./fix";
import { allowServer, pickModel, type Model } from "./models";

export type FixPhase =
  | "starting"
  | "needs-download"
  | "needs-permission"
  | "preparing"
  | "thinking"
  | "checking"
  | "done"
  | "failed"
  | "unavailable";

export interface FixState {
  phase: FixPhase;
  /** 0..1 while a model downloads or loads, when known. */
  progress: number | null;
  progressText: string;
  modelName: string;
  /** For needs-download: how big the download is. */
  downloadSize: string;
  proposal: Proposal | null;
  verdict: Verdict | null;
  /** What went wrong, or why AI Fix can't run. */
  message: string;
  attempt: number;
}

/** Model replies tried per error before giving up. */
const ATTEMPTS = 2;

const BLANK: FixState = { phase: "starting", progress: null, progressText: "", modelName: "", downloadSize: "", proposal: null, verdict: null, message: "", attempt: 0 };

const RANK: Record<Verdict["kind"], number> = { fixed: 0, partial: 1, failed: 2 };

export const fixKey = (d: Diagnostic) => `${d.file ?? ""}:${d.line ?? ""}:${d.message}`;

const stopped = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

class Assistant {
  fixes = $state<Record<string, FixState>>({});
  private running = new Map<string, AbortController>();

  canFix = (d: Diagnostic) => fixable(d) && app.settings.ai.provider !== "off";

  stateOf = (d: Diagnostic): FixState | undefined => this.fixes[fixKey(d)];

  private set(key: string, patch: Partial<FixState>) {
    const now = this.fixes[key];
    this.fixes[key] = { ...BLANK, ...now, ...patch };
  }

  stop(d: Diagnostic) {
    const key = fixKey(d);
    this.running.get(key)?.abort();
    this.running.delete(key);
  }

  dismiss(d: Diagnostic) {
    this.stop(d);
    delete this.fixes[fixKey(d)];
  }

  /** Find a fix for `d`. `download` says the user agreed to download a model. */
  async fix(d: Diagnostic, download = false) {
    const key = fixKey(d);
    this.stop(d);
    const control = new AbortController();
    this.running.set(key, control);
    const { signal } = control;
    this.fixes[key] = { ...BLANK };
    try {
      await this.find(key, d, download, signal);
    } catch (e) {
      if (stopped(e) || signal.aborted) {
        delete this.fixes[key];
        return;
      }
      this.set(key, { phase: "failed", message: errorText(e) });
    } finally {
      if (this.running.get(key) === control) this.running.delete(key);
    }
  }

  private async find(key: string, d: Diagnostic, download: boolean, signal: AbortSignal) {
    const main = app.mainFile;
    const before = app.outcome?.diagnostics ?? [];
    if (!main || !d.file) return this.set(key, { phase: "unavailable", message: "AI Fix needs a main document and an error with a file and line." });
    const texts: Record<string, string> = { [d.file]: await app.textOf(d.file) };
    if (!(main in texts)) texts[main] = await app.textOf(main);

    const check = async (p: Proposal): Promise<Verdict | null> => {
      const changes = applyProposal(p, main, texts);
      if (!changes) return null;
      this.set(key, { phase: "checking" });
      const after = await api.checkFix(main, app.engine, changes);
      if (signal.aborted) throw new DOMException("Stopped", "AbortError");
      return judge(d, before, after, lineShift(p, d, main, texts, changes));
    };

    // 1. Errors with a sure answer, such as a missing package, need no model.
    const rule = ruleFix(d, main, texts[main]);
    if (rule) {
      const verdict = await check(rule);
      // A new error after it (say, an image file that's missing) is a separate problem: still offer it.
      if (verdict && verdict.kind !== "failed") return this.set(key, { phase: "done", proposal: rule, verdict, modelName: "Built-in rule" });
    }

    // 2. Ask the language model.
    const model = await pickModel($state.snapshot(app.settings.ai));
    if (!model) return this.set(key, { phase: "unavailable", message: "AI Fix is turned off in Settings." });
    this.set(key, { modelName: model.name });
    if (!(await this.ready(key, model, download))) return;
    if (signal.aborted) throw new DOMException("Stopped", "AbortError");

    const ex = excerpt(texts[d.file], d.line ?? 1, BEFORE, AFTER);
    const packages = loadedPackages(texts[main]);
    let best: { proposal: Proposal; verdict: Verdict } | null = null;
    let previous: { reply: string; error: string } | undefined;
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      this.set(key, { phase: "thinking", attempt });
      const reply = await model.chat({ system: SYSTEM_PROMPT, user: userPrompt(d, d.file, ex, packages, previous), signal });
      if (signal.aborted) throw new DOMException("Stopped", "AbortError");
      const parsed = parseReply(reply);
      const proposal = parsed && proposalFromReply(parsed, d.file, ex);
      if (!proposal) {
        previous = { reply, error: "it had no usable code block. Put the corrected lines in a ```latex block" };
        continue;
      }
      const verdict = await check(proposal);
      if (!verdict) {
        previous = { reply, error: "the change could not be applied" };
        continue;
      }
      if (!best || RANK[verdict.kind] < RANK[best.verdict.kind]) best = { proposal, verdict };
      if (verdict.kind === "fixed") break;
      previous = { reply, error: `with that change TeX reports: ${verdict.errors[0]?.message ?? "the same error"}` };
    }
    if (best) this.set(key, { phase: "done", ...best });
    else this.set(key, { phase: "failed", message: "The model didn't come up with a usable change. Try again, or pick a larger model in Settings." });
  }

  /** Get the model ready, or record what the user has to do first. True when it can be used. */
  private async ready(key: string, model: Model, download: boolean): Promise<boolean> {
    const r = await model.readiness();
    switch (r.state) {
      case "unavailable":
        this.set(key, { phase: "unavailable", message: r.reason });
        return false;
      case "permission":
        this.set(key, { phase: "needs-permission", message: r.origin });
        return false;
      case "download":
        if (!download) {
          this.set(key, { phase: "needs-download", downloadSize: r.size });
          return false;
        }
        break;
      case "downloading":
      case "ready":
        break;
    }
    // A model that's downloaded still has to be loaded onto the GPU, which takes a moment.
    this.set(key, { phase: "preparing", progress: null, progressText: "" });
    await model.prepare((progress, text) => this.set(key, { progress, progressText: text ?? "" }));
    return true;
  }

  /** Ask for access to the local model server, then try again. Call from a click. */
  async allowAndFix(d: Diagnostic) {
    if (await allowServer(app.settings.ai.serverUrl)) await this.fix(d);
  }

  /** Put the proposal into the source, save and compile. */
  async apply(d: Diagnostic) {
    const key = fixKey(d);
    const p = this.fixes[key]?.proposal;
    if (!p || !app.mainFile) return;
    const main = app.mainFile;
    const texts: Record<string, string> = { [p.file]: await app.textOf(p.file) };
    if (!(main in texts)) texts[main] = await app.textOf(main);
    const changes = applyProposal($state.snapshot(p) as Proposal, main, texts);
    if (!changes) {
      this.set(key, { phase: "failed", message: "The file changed since this fix was made. Run AI Fix again." });
      return;
    }
    delete this.fixes[key];
    if (p.file && p.original.length + p.replacement.length) await app.revealLine(p.file, p.start);
    await app.applyChanges(changes);
  }
}

function errorText(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  if (/out of memory|device lost|GPUDevice/i.test(text)) return "The GPU ran out of memory for this model. Pick a smaller model in Settings.";
  if (text === "cancelled") return "The check was stopped by another compile. Try again.";
  return text;
}

export const assistant = new Assistant();
