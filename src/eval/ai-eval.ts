// Measures AI Fix on the broken documents in cases.ts, with the real TeX
// engine and the same search for a fix the app uses (engine.ts).
//
// npm run eval, then open /ai-eval.html. Settings come from the address:
//   ?provider=webllm&model=Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC
//   ?provider=server&url=http://localhost:1234/v1&name=qwen2.5-coder-7b-instruct
//   ?provider=chrome
// plus &cases=id1,id2 to run some, and &run to start at once. Results are
// shown in a table and kept in window.__eval for scripts.
import type { Diagnostic } from "../lib/api";
import { Compiler } from "../lib/browser/compiler";
import { Workspace } from "../lib/browser/fs";
import { modelStep, ruleStep, type Found } from "../lib/ai/engine";
import { fixable } from "../lib/ai/fix";
import { BROWSER_MODELS, modelFor, type Model } from "../lib/ai/models";
import { DEFAULT_AI, type AiProvider } from "../lib/ai/settings";
import { CASES, type EvalCase } from "./cases";

interface Result {
  id: string;
  note: string;
  error: string;
  outcome: "fixed" | "partial" | "failed" | "no fix" | "no error" | "crashed";
  by: "rule" | "model" | "";
  replies: number;
  seconds: number;
  change: string;
  /** What the model was asked and answered, for looking into failures. */
  transcript: string[];
}

const q = new URLSearchParams(location.search);
const provider = (q.get("provider") ?? "webllm") as AiProvider;
const settings = {
  ...DEFAULT_AI,
  provider,
  model: q.get("model") ?? DEFAULT_AI.model,
  serverUrl: q.get("url") ?? DEFAULT_AI.serverUrl,
  serverModel: q.get("name") ?? DEFAULT_AI.serverModel,
};
const rules = q.get("rules") !== "off";
const picked = q.get("cases")?.split(",") ?? null;
const cases = picked ? CASES.filter((c) => picked.includes(c.id)) : CASES;

const state = { done: false, running: false, status: "", results: [] as Result[], summary: "" };
(window as unknown as { __eval: typeof state }).__eval = state;

document.body.innerHTML = `
<style>
  body { font: 14px system-ui, sans-serif; margin: 24px; color: #222; }
  table { border-collapse: collapse; margin-top: 16px; width: 100%; }
  td, th { border-bottom: 1px solid #ddd; padding: 4px 8px; text-align: left; vertical-align: top; }
  td.change { font: 12px ui-monospace, monospace; white-space: pre-wrap; max-width: 520px; }
  .fixed { color: #15803d; } .partial { color: #a16207; } .failed, .no.fix, .crashed { color: #b91c1c; }
  code { font: 13px ui-monospace, monospace; }
</style>
<h1>AI Fix evaluation</h1>
<p>Model: <code>${provider === "server" ? `${settings.serverModel} at ${settings.serverUrl}` : provider === "webllm" ? settings.model : provider}</code>. ${cases.length} cases${rules ? "" : ", without the built-in rules"}.
Other models: ${BROWSER_MODELS.map((m) => `<a href="?provider=webllm&model=${m.id}">${m.name}</a>`).join(", ")}, <a href="?provider=chrome">Chrome's built-in model</a>.</p>
<button id="run">Run</button> <span id="status"></span>
<p id="summary"></p>
<table><thead><tr><th>Case</th><th>First error</th><th>Outcome</th><th>By</th><th>Time</th><th>Change</th></tr></thead><tbody id="rows"></tbody></table>`;

const $ = (id: string) => document.getElementById(id)!;
const status = (text: string) => {
  state.status = text;
  $("status").textContent = text;
};
const escape = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

function show(r: Result) {
  const row = document.createElement("tr");
  row.innerHTML = `<td><b>${r.id}</b><br><small>${escape(r.note)}</small></td><td>${escape(r.error)}</td><td class="${r.outcome}">${r.outcome}</td><td>${r.by}${r.replies ? ` (${r.replies})` : ""}</td><td>${r.seconds.toFixed(1)}s</td><td class="change">${escape(r.change)}</td>`;
  $("rows").append(row);
}

function describe(f: Found): string {
  const p = f.proposal;
  const lines: string[] = [];
  if (p.usePackage) lines.push(`+ \\usepackage{${p.usePackage}}`);
  for (const l of p.original) lines.push(`- ${l}`);
  for (const l of p.replacement) lines.push(`+ ${l}`);
  return lines.join("\n");
}

async function prepare(model: Model) {
  const r = await model.readiness();
  if (r.state === "unavailable" || r.state === "permission") throw r.state === "unavailable" ? r.reason : "This page can't ask for permission to reach the server.";
  await model.prepare((f, text) => status(`Loading ${model.name}… ${f === null ? "" : Math.round(f * 100) + "%"} ${text ?? ""}`));
}

async function runCase(c: EvalCase, compiler: Compiler, model: Model): Promise<Result> {
  const result: Result = { id: c.id, note: c.note, error: "", outcome: "no error", by: "", replies: 0, seconds: 0, change: "", transcript: [] };
  const recorded: Pick<Model, "chat"> = {
    chat: async (req) => {
      const reply = await model.chat(req);
      result.transcript.push(`ASKED:\n${req.user}\n\nANSWERED:\n${reply}`);
      return reply;
    },
  };
  const root = await navigator.storage.getDirectory();
  await root.removeEntry(`ai-eval-${c.id}`, { recursive: true }).catch(() => {});
  const ws = new Workspace(await root.getDirectoryHandle(`ai-eval-${c.id}`, { create: true }));
  await ws.write("main.tex", c.source);
  const rootKey = `ai-eval/${c.id}`;
  const outcome = await compiler.build(ws, rootKey, "main.tex", null, "fast", null);
  // The first error with a place in the source, as people read them; else one a rule handles.
  const target: Diagnostic | undefined = outcome.diagnostics.find((d) => fixable(d) && d.line !== null) ?? outcome.diagnostics.find(fixable);
  const anyError = outcome.diagnostics.find((d) => d.severity === "error");
  if (!target) {
    result.error = anyError ? `${anyError.message} (no line)` : "";
    result.outcome = anyError ? "no fix" : "no error";
    return result;
  }
  result.error = `${target.line}: ${target.message}`;
  const started = performance.now();
  const job = {
    target,
    mainFile: "main.tex",
    texts: { "main.tex": c.source },
    before: outcome.diagnostics,
    checkBuild: (changes: Record<string, string>) => compiler.check(ws, rootKey, "main.tex", null, changes),
  };
  // ?rules=off measures the model alone, on the cases rules would fix.
  const found = (rules ? await ruleStep(job) : null) ?? (await modelStep(job, recorded));
  result.seconds = (performance.now() - started) / 1000;
  if (!found) {
    result.outcome = "no fix";
    return result;
  }
  result.outcome = found.verdict.kind;
  result.by = found.replies ? "model" : "rule";
  result.replies = found.replies;
  result.change = describe(found) + (found.verdict.kind === "fixed" ? "" : `\n→ ${found.verdict.errors.map((e) => e.message).join(" | ")}`);
  return result;
}

async function run() {
  if (state.running) return;
  state.running = true;
  state.done = false;
  state.results = [];
  $("rows").innerHTML = "";
  try {
    const model = modelFor(settings);
    if (!model) throw "Pick a provider: webllm, server or chrome.";
    await prepare(model);
    const compiler = new Compiler();
    for (const [i, c] of cases.entries()) {
      status(`${i + 1}/${cases.length}: ${c.id}`);
      let r: Result;
      try {
        r = await runCase(c, compiler, model);
      } catch (e) {
        r = { id: c.id, note: c.note, error: String(e), outcome: "crashed", by: "", replies: 0, seconds: 0, change: "", transcript: [] };
      }
      state.results.push(r);
      show(r);
    }
    const scored = state.results.filter((r) => r.outcome !== "no error");
    const fixed = scored.filter((r) => r.outcome === "fixed");
    const byModel = scored.filter((r) => r.by !== "rule");
    const time = fixed.reduce((t, r) => t + r.seconds, 0) / Math.max(1, fixed.length);
    state.summary = `Fixed ${fixed.length} of ${scored.length} (${fixed.filter((r) => r.by === "model").length} of ${byModel.length} by the model, ${fixed.filter((r) => r.by === "rule").length} by rules). Average time for a fix: ${time.toFixed(1)}s.`;
    $("summary").textContent = state.summary;
    status("Done.");
  } catch (e) {
    status(`Stopped: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    state.running = false;
    state.done = true;
  }
}

$("run").addEventListener("click", run);
if (q.has("run")) run();
