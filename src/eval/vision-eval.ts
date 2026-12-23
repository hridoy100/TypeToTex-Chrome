// Measures how well a vision model copies tables and formulas, corrects grammar and
// continues sentences. Every picture is typeset here from a known answer, so scoring is exact:
// tables cell by cell, formulas by typesetting the copy and comparing the two pictures.
//
// npm run eval, then /vision-eval.html. ?provider=webllm (default) uses the browser vision model,
// ?provider=server&url=…&name=… a local server's, ?provider=chrome Chrome's own.
// &check gives the right answers in place of a model, to test the scoring itself.
// &model=Qwen2.5 uses another browser picture model than the usual one, once it is downloaded.
// &cases=words,matrix asks only those, by id.
// &only=tables,formulas,grammar,suggest and &run as in ai-eval.html. Results: window.__eval.
import { Compiler } from "../lib/browser/compiler";
import { Workspace } from "../lib/browser/fs";
import { croppedPage, plainPicture } from "../lib/ai/images";
import { pickVisionModel, type Model } from "../lib/ai/models";
import { VISION_MODELS } from "../lib/ai/vision";
import { DEFAULT_AI, type AiProvider } from "../lib/ai/settings";
import { SUGGEST_SYSTEM, cleanSuggestion, suggestPrompt } from "../lib/ai/suggest";
import { packagesUsed } from "../lib/ai/fix";
import { EQUATION_SYSTEM, EQUATION_USER, TABLE_SYSTEM, TABLE_USER, readEquation, readTable, type Reading } from "../lib/pictures/reading";
import { applyEdits, hide, reveal, systemFor, wordEdits } from "../lib/writing/writing";
import { EQUATIONS, GRAMMAR, SUGGEST, TABLES, type TableCase } from "./vision-cases";

interface Result { group: string; id: string; ok: boolean; score: string; seconds: number; detail: string; reply: string }

const q = new URLSearchParams(location.search);
const wanted = q.get("model")?.toLowerCase();
const trial = wanted ? VISION_MODELS.find((m) => m.name.toLowerCase().includes(wanted)) : undefined;
const settings = { ...DEFAULT_AI, visionModel: trial?.id ?? DEFAULT_AI.visionModel, provider: (q.get("provider") ?? "webllm") as AiProvider, serverUrl: q.get("url") ?? DEFAULT_AI.serverUrl, serverVisionModel: q.get("name") ?? "" };
const cases = q.get("cases")?.split(",");
const chosen = <T extends { id: string }>(all: T[]) => (cases ? all.filter((c) => cases.includes(c.id)) : all);
const [tables, equations, grammar] = [chosen(TABLES), chosen(EQUATIONS), chosen(GRAMMAR)];
const only = q.get("only")?.split(",") ?? ["tables", "formulas", "grammar", "suggest"];
const state = { done: false, running: false, status: "", summary: [] as string[], results: [] as Result[] };
(window as unknown as { __eval: typeof state }).__eval = state;

document.body.innerHTML = `
<style>
  body { font: 14px system-ui, sans-serif; margin: 24px; color: #222; background: white; }
  table { border-collapse: collapse; margin-top: 16px; width: 100%; }
  td, th { border-bottom: 1px solid #ddd; padding: 4px 8px; text-align: left; vertical-align: top; }
  td img { max-width: 320px; max-height: 140px; } pre { margin: 0; font: 12px ui-monospace, monospace; white-space: pre-wrap; max-width: 520px; }
  .yes { color: #15803d; } .no { color: #b91c1c; } button { font: inherit; padding: 4px 12px; }
</style>
<h1>Reading and writing test</h1>
<button id="run">Run</button> <button id="copy" hidden>Copy the results</button> <span id="status"></span>
<pre id="summary"></pre>
<table><thead><tr><th>Case</th><th>Picture</th><th>Score</th><th>Time</th><th>Answer</th></tr></thead><tbody id="rows"></tbody></table>`;
const $ = (id: string) => document.getElementById(id)!;
const status = (text: string) => ($("status").textContent = state.status = text);

function show(r: Result, picture?: Blob) {
  state.results.push(r);
  const row = document.createElement("tr");
  row.innerHTML = `<td>${r.group}<br><b>${r.id}</b></td><td></td><td class="${r.ok ? "yes" : "no"}">${r.score}</td><td>${r.seconds.toFixed(1)}s</td><td><pre></pre></td>`;
  row.querySelector("pre")!.textContent = r.detail;
  if (picture) {
    const img = document.createElement("img");
    img.src = URL.createObjectURL(picture);
    row.children[1].append(img);
  }
  $("rows").append(row);
}

function tableSource(c: TableCase): { latex: string; cells: Map<string, string> } {
  const cells = new Map<string, string>();
  const taken = new Set<string>();
  const width = Math.max(...c.rows.map((row) => row.reduce((n, x) => n + (typeof x === "string" ? 1 : x[1]), 0)));
  const lines = c.rows.map((row, i) => {
    const out: string[] = [];
    let col = 0;
    let next = 0;
    while (col < width) {
      if (taken.has(`${i},${col}`)) { out.push(""); col++; continue; }
      const x = row[next++] ?? "";
      const [text, cols, rows] = typeof x === "string" ? [x, 1, 1] : [x[0], x[1], x[2] ?? 1];
      for (let k = 1; k < rows; k++) taken.add(`${i + k},${col}`);
      cells.set(`${i},${col},${rows},${cols}`, text);
      const inner = rows > 1 ? `\\smash{\\raisebox{-0.5\\normalbaselineskip}{${text}}}` : text;
      out.push(cols > 1 ? `\\multicolumn{${cols}}{c}{${inner}}` : inner);
      col += cols;
    }
    const rule = c.lines ? " \\hline" : i === c.head - 1 ? " \\midrule" : "";
    return `${out.join(" & ")} \\\\${rule}`;
  });
  const spec = c.lines ? `|${"c|".repeat(width)}` : `l${"r".repeat(width - 1)}`;
  const latex = `\\begin{tabular}{${spec}}\n${c.lines ? "\\hline" : "\\toprule"}\n${lines.join("\n")}\n${c.lines ? "" : "\\bottomrule\n"}\\end{tabular}`;
  return { latex, cells };
}

const bare = (s: string) => s.replace(/\\(textbf|textit|mathrm|text)\{([^{}]*)\}/g, "$2").replace(/[\s${}]|\\,/g, "").replace(/\\pm/g, "±").replace(/\\%/g, "%").replace(/−|--/g, "-");

function scoreTable(want: Map<string, string>, got: Reading | null): { right: number; wrong: string[] } {
  const have = new Map(got?.cells.map((c) => [`${c.row},${c.col},${c.rows},${c.cols}`, c.text]));
  const wrong: string[] = [];
  for (const [at, text] of want) if (bare(have.get(at) ?? (text ? "(missing)" : "")) !== bare(text)) wrong.push(`${at.split(",").slice(0, 2).join(",")}: ${text} → ${have.get(at) ?? "(missing)"}`);
  return { right: want.size - wrong.length, wrong };
}

/** Whether two pictures show the same, allowing a slight shift. */
async function same(a: Blob, b: Blob): Promise<boolean> {
  const [x, y] = await Promise.all([a, b].map((p) => createImageBitmap(p)));
  if (Math.abs(x.width - y.width) > 4 || Math.abs(x.height - y.height) > 4) return false;
  const [w, h] = [Math.max(x.width, y.width), Math.max(x.height, y.height)];
  const data = [x, y].map((bitmap) => {
    const ctx = new OffscreenCanvas(w, h).getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h).data;
  });
  let ink = 0;
  let off = 0;
  for (let i = 0; i < data[0].length; i += 4) {
    if (data[0][i] < 128) ink++;
    if (Math.abs(data[0][i] - data[1][i]) > 100) off++;
  }
  return off < ink * 0.06;
}

async function run() {
  if (state.running) return;
  Object.assign(state, { running: true, done: false, results: [], summary: [] });
  $("rows").innerHTML = "";
  const all = performance.now();
  try {
    if (wanted && !trial) throw `no picture model is called "${wanted}": there are ${VISION_MODELS.map((m) => m.name).join(", ")}`;
    const checking = q.has("check");
    let answer = "";
    const model: Model | null = checking
      ? { id: "server", name: "Known answers", readiness: async () => ({ state: "ready" }), prepare: async () => {}, chat: async () => answer }
      : await pickVisionModel(settings);
    if (!model) throw "No model.";
    const ready = await model.readiness();
    if (ready.state !== "ready") throw `${model.name}: ${ready.state === "download" ? "not downloaded in this browser" : ready.state === "unavailable" ? ready.reason : ready.state}`;
    const t0 = performance.now();
    await model.prepare((f) => status(`Loading ${model.name}… ${f === null ? "" : `${Math.round(f * 100)}%`}`));
    state.summary.push(`${model.name}, loaded in ${((performance.now() - t0) / 1000).toFixed(0)}s`);
    const root = await navigator.storage.getDirectory();
    const ws = new Workspace(await root.getDirectoryHandle("vision-eval", { create: true }));
    await ws.write("main.tex", "x");
    const compiler = new Compiler();
    const typeset = async (body: string, scale: number, packages: string[] = []) => {
      const uses = ["booktabs", "amsmath", "amssymb", ...packages.filter((p) => !["amsmath", "amssymb", "array"].includes(p))];
      const { pdf } = await compiler.typeset(ws, "vision-eval", "main.tex", null, `\\documentclass{article}\n${uses.map((p) => `\\usepackage{${p}}`).join("\n")}\n\\pagestyle{empty}\n\\begin{document}\n\\noindent ${body}\n\\end{document}\n`);
      return (pdf && (await croppedPage(pdf, scale))?.image) || null;
    };
    const asked = async (m: Model, system: string, user: string, images: Blob[] | undefined, maxTokens: number, exact = true) => {
      const start = performance.now();
      const reply = await m.chat({ system, user, images, temperature: 0, exact, maxTokens });
      return { reply, seconds: (performance.now() - start) / 1000 };
    };

    if (only.includes("tables") && tables.length) {
      let right = 0, cells = 0, whole = 0;
      for (const [i, c] of tables.entries()) {
        status(`Table ${i + 1} of ${tables.length}: ${c.id}`);
        const { latex, cells: want } = tableSource(c);
        const picture = await typeset(latex, 2);
        if (!picture) throw `TeX made no picture of ${c.id}`;
        answer = `<table>${c.rows.map((_, i) => `<tr>${[...want].filter(([at]) => at.startsWith(`${i},`)).map(([at, text]) => { const [, , rows, cols] = at.split(","); const tag = i < c.head ? "th" : "td"; return `<${tag} rowspan="${rows}" colspan="${cols}">${text.replace(/\$\\pm\$/g, "±").replace(/\$-\$/g, "-").replace(/\\%/g, "%")}</${tag}>`; }).join("")}</tr>`).join("")}</table>`;
        const { reply, seconds } = await asked(model, TABLE_SYSTEM, TABLE_USER, [await plainPicture(picture, 1600)], 2500);
        const s = scoreTable(want, readTable(reply));
        right += s.right;
        cells += want.size;
        if (!s.wrong.length) whole++;
        show({ group: "Table", id: c.id, ok: !s.wrong.length, score: `${s.right}/${want.size}`, seconds, detail: s.wrong.join("\n") || "all cells right", reply }, picture);
      }
      state.summary.push(`Tables: ${right} of ${cells} cells right (${Math.round((100 * right) / cells)}%), ${whole} of ${tables.length} tables without a mistake`);
    }
    if (only.includes("formulas") && equations.length) {
      let good = 0;
      for (const [i, c] of equations.entries()) {
        status(`Formula ${i + 1} of ${equations.length}: ${c.id}`);
        const picture = await typeset(`$\\displaystyle ${c.latex}$`, 3);
        if (!picture) throw `TeX made no picture of ${c.id}`;
        answer = `\\[ ${c.latex} \\]`;
        const { reply, seconds } = await asked(model, EQUATION_SYSTEM, EQUATION_USER, [await plainPicture(picture, 1600)], 700);
        const got = readEquation(reply);
        const copy = got ? await typeset(`$\\displaystyle ${got}$`, 3, packagesUsed(got)).catch(() => null) : null;
        const ok = !!copy && (await same(picture, copy));
        if (ok) good++;
        show({ group: "Formula", id: c.id, ok, score: ok ? "same" : copy ? "differs" : "doesn't compile", seconds, detail: got, reply }, picture);
      }
      state.summary.push(`Formulas: ${good} of ${equations.length} typeset the same as the picture`);
    }
    if (only.includes("grammar") && grammar.length) {
      let good = 0;
      for (const [i, c] of grammar.entries()) {
        status(`Grammar ${i + 1} of ${grammar.length}: ${c.id}`);
        const h = hide(c.text);
        const { reply, seconds } = await asked(model, systemFor("grammar", h), h.text, undefined, 200);
        const back = reveal(reply, h, "grammar", true);
        const text = back.text === null ? c.text : applyEdits(c.text, wordEdits(c.text, { from: 0, to: c.text.length }, back.text));
        const hits = c.want.filter((w) => w.test(text)).length;
        if (hits === c.want.length) good++;
        show({ group: "Grammar", id: c.id, ok: hits === c.want.length, score: `${hits}/${c.want.length}`, seconds, detail: back.text === null ? `refused: ${back.problem}\n${reply}` : text, reply });
      }
      state.summary.push(`Grammar: ${good} of ${grammar.length} texts fully corrected`);
    }
    if (only.includes("suggest") && !cases) {
      for (const [i, prefix] of SUGGEST.entries()) {
        status(`Autocomplete ${i + 1}`);
        const { reply, seconds } = await asked(model, SUGGEST_SYSTEM, suggestPrompt({ prefix, suffix: "" }), undefined, 40, false);
        const text = cleanSuggestion(reply, { prefix, suffix: "" });
        show({ group: "Autocomplete", id: String(i + 1), ok: !!text, score: text ? "answer" : "nothing", seconds, detail: `${prefix.split("\n").at(-1)}▸${text ?? ""}`, reply });
      }
    }
    await root.removeEntry("vision-eval", { recursive: true });
    state.summary.push(`Took ${Math.round((performance.now() - all) / 1000)}s, ${Math.round(state.results.reduce((n, r) => n + r.seconds, 0))}s of it waiting for the model`);
    status("Done.");
  } catch (e) {
    status(`Stopped: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    $("summary").textContent = state.summary.join("\n");
    $("copy").hidden = !state.results.length;
    state.running = false;
    state.done = true;
  }
}

$("run").addEventListener("click", run);
$("copy").addEventListener("click", async () => {
  await navigator.clipboard.writeText([state.status, ...state.summary, ...state.results.map((r) => `${r.group} ${r.id}: ${r.score}, ${r.seconds.toFixed(1)}s\n${r.detail}${r.ok ? "" : `\nThe model's reply: ${r.reply}`}`)].join("\n"));
  $("copy").textContent = "Copied";
});
if (q.has("run")) run();
