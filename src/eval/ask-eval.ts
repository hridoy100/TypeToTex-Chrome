// Measures answers about a project and about figures: whether they're right, linked to the
// right place, and whether a question without an answer gets an honest "it doesn't say".
//
// npm run eval, then /ask-eval.html. ?provider, &url, &name and &check as in vision-eval.html;
// &only=project,figures,hard,papers (hard: charts as papers draw them, papers: figures from real ones, both only when asked for); &steps=1 has the model first copy a chart
// into a table, and answer with what is calculated from that as well as the picture. &run starts at once. Results: window.__eval.
import { downloadedModels, pickAnswerer, pickVisionModel, type Model } from "../lib/ai/models";
import { DEFAULT_AI, type AiProvider } from "../lib/ai/settings";
import { plainPicture } from "../lib/ai/images";
import { ASK_SYSTEM, askPrompt } from "../lib/project/answer";
import { FIGURE_SYSTEM, TABLE_SYSTEM, figurePrompt, markdownTable } from "../lib/project/figureAsk";
import { readProject, type Passage } from "../lib/project/map";
import { Search, tableFacts } from "../lib/project/search";
import { FIGURES, HEIGHT, WIDTH, type FigureCase } from "./figure-cases";
import { HARD_FIGURES } from "./hard-figures";
import { PAPER_FIGURES } from "./paper-cases";
import { PROJECTS } from "./project-cases";
import { byKind, percent, scoreFigure, scoreProject, type Score } from "./score";

interface Result extends Score { group: string; kind: string; q: string; seconds: number; reply: string }

const params = new URLSearchParams(location.search);
const settings = { ...DEFAULT_AI, provider: (params.get("provider") ?? "webllm") as AiProvider, serverUrl: params.get("url") ?? DEFAULT_AI.serverUrl, serverModel: params.get("name") ?? DEFAULT_AI.serverModel, serverVisionModel: params.get("name") ?? "" };
const only = params.get("only")?.split(",") ?? ["project", "figures"];
const state = { done: false, running: false, status: "", summary: [] as string[], results: [] as Result[] };
(window as unknown as { __eval: typeof state }).__eval = state;

document.body.innerHTML = `
<style>
  body { font: 14px system-ui, sans-serif; margin: 24px; color: #222; background: white; }
  table { border-collapse: collapse; margin-top: 16px; width: 100%; }
  td, th { border-bottom: 1px solid #ddd; padding: 4px 8px; text-align: left; vertical-align: top; }
  img { max-width: 260px; display: block; } pre { margin: 0; font: 12px ui-monospace, monospace; white-space: pre-wrap; max-width: 620px; }
  .yes { color: #15803d; } .no { color: #b91c1c; } button { font: inherit; padding: 4px 12px; }
</style>
<h1>Questions and answers test</h1>
<button id="run">Run</button> <button id="get" hidden></button> <button id="copy" hidden>Copy the results</button> <span id="status" role="status"></span>
<pre id="summary"></pre>
<table><thead><tr><th>About</th><th>Question</th><th>Result</th><th>Time</th><th>Answer</th></tr></thead><tbody id="rows"></tbody></table>`;
const $ = (id: string) => document.getElementById(id)!;
const status = (text: string) => ($("status").textContent = state.status = text);

function show(r: Result, picture?: Blob) {
  state.results.push(r);
  const row = document.createElement("tr");
  for (const [text, style] of [[`${r.group}\n${r.kind}`, ""], [r.q, ""], [`${r.ok ? "right" : r.invented ? "made up" : "wrong"}${r.linked ? "" : ", wrong place"}${!r.ok && r.warned ? ", warned" : ""}`, r.ok ? "yes" : "no"], [`${r.seconds.toFixed(1)}s`, ""], [r.text, ""]]) {
    const cell = row.insertCell();
    cell.className = style;
    const pre = document.createElement("pre");
    pre.textContent = text;
    cell.append(pre);
  }
  if (picture) {
    const img = document.createElement("img");
    img.src = URL.createObjectURL(picture);
    img.alt = "";
    row.cells[0].append(img);
  }
  $("rows").append(row);
}

/** Right answers in words, by figure and question, for the copied results. */
const rights = new Map<string, string>();

function drawn(f: FigureCase): Promise<Blob> {
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT);
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, WIDTH, HEIGHT);
  f.draw?.(c);
  return canvas.convertToBlob({ type: "image/png" });
}

async function run(allowed = false) {
  if (state.running) return;
  ($("get") as HTMLButtonElement).hidden = ($("copy") as HTMLButtonElement).hidden = true;
  Object.assign(state, { running: true, done: false, results: [], summary: [] });
  $("rows").innerHTML = "";
  const start = performance.now();
  try {
    let known = "";
    let failures = 0;
    const checking = params.has("check");
    const pick = async (from: typeof pickAnswerer): Promise<Model> => {
      if (checking) return { id: "server", name: "Known answers", readiness: async () => ({ state: "ready" }), prepare: async () => {}, chat: async () => known };
      let model = await from(settings);
      // With nothing downloaded, the one to get is the one that can do both parts.
      if (model && (await model.readiness()).state === "download") model = await pickVisionModel(settings);
      if (!model) throw "No model.";
      const ready = await model.readiness();
      if (ready.state === "download" && !allowed) {
        const here = (await downloadedModels().catch(() => [])).map((m) => m.name).join(", ");
        const get = $("get") as HTMLButtonElement;
        get.textContent = `Download ${model.name} (${ready.size}) and run`;
        get.hidden = false;
        throw `${model.name} isn't downloaded in this copy of the extension (${location.host}). Downloaded here: ${here || "nothing"}`;
      }
      if (ready.state !== "ready" && ready.state !== "download") throw `${model.name}: ${ready.state === "unavailable" ? ready.reason : ready.state}`;
      const chosen = model;
      await chosen.prepare((f) => status(`${ready.state === "download" ? "Downloading" : "Loading"} ${chosen.name}… ${f === null ? "" : `${Math.round(f * 100)}%`}`));
      return model;
    };
    const timed = async (ask: () => Promise<string>) => {
      const t = performance.now();
      // One failure, such as running out of graphics memory, shouldn't lose the rest.
      const reply = await ask().catch((e) => {
        if (++failures > 5) throw e;
        return `(failed: ${e instanceof Error ? e.message : String(e)})`;
      });
      return { reply, seconds: (performance.now() - t) / 1000 };
    };

    if (only.includes("project")) {
      const model = await pick(pickAnswerer);
      state.summary.push(`Project answers by ${model.name}`);
      for (const project of PROJECTS) {
        const search = new Search(readProject(project.files, project.main));
        const own: Result[] = [];
        for (const q of project.questions) {
          status(`${project.id}: ${q.q}`);
          const given = search.gather(q.q);
          known = q.kind === "absent" ? "The project doesn't say." : `${q.from.map((f) => given.find((p) => `${p.name}\n${p.text}`.includes(f))).map((p) => (p ? `${p.name}: ${p.text}${askPrompt(q.q, [p]).split("Worked out from this table:")[1]?.split("\n\nQuestion")[0] ?? ""} [${given.indexOf(p) + 1}].` : "")).join("\n")}`;
          // Nothing found is an answer too: the app says so without asking a model.
          const { reply, seconds } = given.length ? await timed(() => model.chat({ system: ASK_SYSTEM, user: askPrompt(q.q, given), temperature: 0, exact: true, maxTokens: 400 })) : { reply: "The project doesn't say.", seconds: 0 };
          const r = { ...scoreProject(q, reply, given), group: project.id, kind: q.kind, q: q.q, seconds, reply };
          own.push(r);
          show(r);
        }
        const asked = own.filter((r) => r.kind !== "absent");
        const absent = own.filter((r) => r.kind === "absent");
        const wrong = own.filter((r) => !r.ok);
        state.summary.push(
          `${project.id}: right ${percent(asked.filter((r) => r.ok).length, asked.length)}; linked to the right place ${percent(asked.filter((r) => r.linked).length, asked.length)}; made up an answer to ${absent.filter((r) => r.invented).length} of ${absent.length} questions without one; ${wrong.filter((r) => r.warned).length} of ${wrong.length} wrong answers had a warning`,
          `   ${byKind(own)}; ${(own.reduce((n, r) => n + r.seconds, 0) / own.length).toFixed(1)}s each`,
        );
        $("summary").textContent = state.summary.join("\n");
      }
    }

    for (const [set, title, figures] of [["figures", "Figures", FIGURES], ["hard", "Hard figures", HARD_FIGURES], ["papers", "Paper figures", PAPER_FIGURES.filter((f) => f.picture)]] as const) {
      if (!only.includes(set)) continue;
      if (!figures.length) throw new Error("the pictures aren't here: see src/eval/paper-figures/CREDITS.md");
      const model = await pick(pickVisionModel);
      const steps = params.has("steps");
      state.summary.push(`Figure answers by ${model.name}${steps ? ", copying the data into a table first" : ""}`);
      const own: Result[] = [];
      for (const f of figures) {
        const picture = await plainPicture(f.picture ? await (await fetch(f.picture)).blob() : await drawn(f), 1024);
        const passage = { kind: "figure", file: "main.tex", line: 1, end: 1, name: f.caption, section: "", text: "", refers: [], label: null } satisfies Passage;
        let table: ReturnType<typeof markdownTable> = null;
        if (steps && !checking) {
          status(`${f.id}: writing it down`);
          table = markdownTable(await model.chat({ system: TABLE_SYSTEM, user: "Copy the data of this chart.", images: [picture], temperature: 0, exact: true, maxTokens: 500 }));
        }
        for (const [i, q] of f.questions.entries()) {
          status(`${f.id}: ${q.q}`);
          known = q.right ? q.right : q.kind === "absent" ? "The figure doesn't show that." : `${q.near?.[0] ?? ""} ${(q.want ?? []).map((w) => w.source.split("|")[0].replace(/\\b|\(\?:|\)|\?/g, "")).join(" ")}`;
          const user = figurePrompt(passage, q.q, { image: true, words: null, said: table ? [`Values read off the picture, only approximate: ${table.rows.map((r) => r.map((v, k) => `${table!.columns[k]} ${v}`).join(", ")).join("; ")}`, ...tableFacts(table, q.q)] : [] });
          const { reply, seconds } = await timed(() => model.chat({ system: FIGURE_SYSTEM, user, images: [picture], temperature: 0, exact: true, maxTokens: 350 }));
          if (q.right) rights.set(`${f.id} ${q.q}`, q.right);
          const r = { ...scoreFigure(q, reply), group: f.id, kind: q.kind, q: q.q, seconds, reply };
          own.push(r);
          show(r, i ? undefined : picture);
        }
      }
      const absent = own.filter((r) => r.kind === "absent");
      const asked = own.filter((r) => r.kind !== "absent");
      state.summary.push(
        `${title}: right ${percent(asked.filter((r) => r.ok).length, asked.length)}; made up an answer to ${absent.filter((r) => r.invented).length} of ${absent.length} questions without one`,
        `   ${byKind(own)}; ${(own.reduce((n, r) => n + r.seconds, 0) / own.length).toFixed(1)}s each`,
        `   ${figures.map((f) => `${f.id} ${own.filter((r) => r.group === f.id && r.ok).length}/${f.questions.length}`).join(", ")}`,
      );
      $("summary").textContent = state.summary.join("\n");
    }
    state.summary.push(`Took ${((performance.now() - start) / 60000).toFixed(1)} minutes`);
    status("Done");
  } catch (e) {
    status(`Stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  $("summary").textContent = state.summary.join("\n");
  ($("copy") as HTMLButtonElement).hidden = false;
  Object.assign(state, { done: true, running: false });
}

$("run").onclick = () => void run();
$("get").onclick = () => void run(true);
$("copy").onclick = async () => {
  const wrong = state.results.filter((r) => !r.ok || !r.linked).map((r) => `- [${r.group}, ${r.kind}] ${r.q}\n  ${r.reply.replace(/\s+/g, " ").slice(0, 300)}${rights.has(`${r.group} ${r.q}`) ? `\n  Should be: ${rights.get(`${r.group} ${r.q}`)}` : ""}`);
  await navigator.clipboard.writeText(`${state.summary.join("\n")}\n${state.status}\n\nNot right:\n${wrong.join("\n")}`);
  status("Copied");
};
if (params.has("run")) void run();
