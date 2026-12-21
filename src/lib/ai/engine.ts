// The search for a fix, apart from the app: AI Fix and the evaluation page
// (ai-eval.html) both run this, so what's measured is what ships.
import type { Diagnostic } from "../api";
import {
  AFTER, BEFORE, SYSTEM_PROMPT, adviceFor, applyProposal, excerpt, isLoaded, missingFileFix, structureExcerpt, structureFix, judge, lineShift, loadedPackages, parseReply, proposalsFromReply, ruleFix, userPrompt,
  type Proposal, type Verdict,
} from "./fix";
import type { Model } from "./models";

export interface FixJob {
  target: Diagnostic;
  mainFile: string;
  /** Current text of the target's file and of the main document. */
  texts: Record<string, string>;
  /** Every file in the project, for errors about files that can't be found. */
  files?: string[];
  /** Every problem of the build that failed. */
  before: Diagnostic[];
  /** Typeset with these files replaced, in memory; returns the problems. */
  checkBuild: (changes: Record<string, string>) => Promise<Diagnostic[]>;
  signal?: AbortSignal;
  onPhase?: (phase: "thinking" | "checking", attempt: number) => void;
}

export interface Found {
  proposal: Proposal;
  verdict: Verdict;
  /** Model replies it took (0 for a rule). */
  replies: number;
}

/** Model replies tried per error before giving up. */
export const ATTEMPTS = 2;

const RANK: Record<Verdict["kind"], number> = { fixed: 0, partial: 1, failed: 2 };

const halt = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException("Stopped", "AbortError");
};

async function check(job: FixJob, p: Proposal, attempt: number): Promise<Verdict | null> {
  const changes = applyProposal(p, job.mainFile, job.texts);
  if (!changes) return null;
  job.onPhase?.("checking", attempt);
  const after = await job.checkBuild(changes);
  halt(job.signal);
  return judge(job.target, job.before, after, lineShift(p, job.target, job.mainFile, job.texts, changes));
}

/** A fix from the built-in rules (a missing package), if one applies and TeX agrees. */
export async function ruleStep(job: FixJob): Promise<Found | null> {
  const others = Object.entries(job.texts).filter(([path]) => path !== job.mainFile).map(([, text]) => text);
  const target = job.target;
  const rule = ruleFix(target, job.mainFile, job.texts[job.mainFile] ?? "", others)
    ?? structureFix(target, target.file ? job.texts[target.file] : undefined)
    ?? missingFileFix(target, target.file ? job.texts[target.file] : undefined, job.files ?? [], job.mainFile, Object.values(job.texts));
  if (!rule) return null;
  const verdict = await check(job, rule, 0);
  // A new error after it (say, an image file that's missing) is a separate problem: still offer it.
  return verdict && verdict.kind !== "failed" ? { proposal: rule, verdict, replies: 0 } : null;
}

/** Models run one request at a time: a browser model has one GPU context, and a local server is faster that way. */
let queue: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work, work);
  queue = run.catch(() => {});
  return run;
}

/** Ask the model, check each answer with TeX, and return the best (a checked fix if there is one). */
export async function modelStep(job: FixJob, model: Pick<Model, "chat">): Promise<Found | null> {
  const d = job.target;
  const file = d.file;
  if (!file) return null;
  const ex = structureExcerpt(d, job.texts[file] ?? "") ?? excerpt(job.texts[file] ?? "", d.line ?? 1, BEFORE, AFTER);
  // Packages loaded anywhere the job has text for: the main file and the preamble files it inputs.
  const packages = [...new Set(Object.values(job.texts).flatMap(loadedPackages))];
  let best: Found | null = null;
  let previous: { reply: string; error: string } | undefined;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    job.onPhase?.("thinking", attempt);
    // A second try is asked for more variety: the first answer may have been a copy.
    const temperature = attempt === 1 ? 0.2 : 0.7;
    const reply = await oneAtATime(() => model.chat({ system: SYSTEM_PROMPT, user: userPrompt(d, file, ex, packages, previous), temperature, signal: job.signal }));
    halt(job.signal);
    const parsed = parseReply(reply);
    // Without an explanation from the model, say what the error usually means.
    const fallback = adviceFor(d);
    if (parsed && !parsed.explanation && fallback) parsed.explanation = fallback;
    // Small models often add a \usepackage for a package that is already loaded: drop it.
    const candidates = (parsed ? proposalsFromReply(parsed, file, ex, d.line) : [])
      .map((c) => (c.usePackage && isLoaded(c.usePackage, packages) ? { ...c, usePackage: null } : c))
      .filter((c) => c.usePackage || c.original.length || c.replacement.length)
      // They also add packages "just in case": try the change on its own first, and keep the package only if it's needed.
      .flatMap((c) => (c.usePackage && (c.original.length || c.replacement.length) ? [{ ...c, usePackage: null }, c] : [c]));
    if (!candidates.length) {
      const unchanged = parsed && parsed.fixed.split("\n").every((l) => !l.trim() || ex.lines.some((o) => o.trim() === l.trim()));
      previous = { reply, error: unchanged ? "you wrote the line unchanged, so the error is still there. The line must change" : "it wasn't a corrected version of the line. Write only the corrected line in a ```latex block" };
      continue;
    }
    let last: Verdict | null = null;
    for (const proposal of candidates) {
      const verdict = await check(job, proposal, attempt);
      if (!verdict) continue;
      last = verdict;
      if (!best || RANK[verdict.kind] < RANK[best.verdict.kind]) best = { proposal, verdict, replies: attempt };
      if (verdict.kind === "fixed") break;
    }
    if (best?.verdict.kind === "fixed") break;
    const reported = last && last.kind !== "fixed" ? last.errors[0]?.message : null;
    previous = { reply, error: last ? `with that change TeX reports: ${reported ?? "the same error"}` : "the change could not be applied" };
  }
  return best;
}
