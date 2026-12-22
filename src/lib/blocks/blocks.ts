/**
 * Finds the block of LaTeX around the cursor or a selection (a figure, a drawing, a table),
 * wraps it in \resizebox the way TeX needs it, and cuts it out to go in a file of its own.
 * Plain logic with no editor in it.
 */
import { uncommented } from "../browser/structure";
import { masked } from "../tables/table";

export interface Block {
  env: string;
  from: number;
  to: number;
}

export interface Range {
  from: number;
  to: number;
}

/** Environments that float or stack things: their captions and labels can't go in a box. */
const HOLDERS = /^(figure|table|wrapfigure|wraptable|sidewaysfigure|sidewaystable|subfigure|subtable|teaserfigure|minipage|center)\*?$/;
/** Environments that are one thing on the page, which a box can hold. */
const BODIES = /^(tabular[*xy]?|tikzpicture|circuitikz|forest|pspicture|picture|adjustbox|array)$/;
/** Environments the tools are offered for. */
const OFFERED = /^(figure|table|wrapfigure|wraptable|sidewaysfigure|sidewaystable|teaserfigure|tikzpicture|tabular[*xy]?|algorithm|lstlisting|circuitikz|forest)\*?$/;

const VERBATIM = /\\begin\s*\{(verbatim\*?|Verbatim|lstlisting|minted)\}|\\(verb|lstinline|mintinline)(?![A-Za-z])/;

const cache = { source: "", blocks: [] as Block[] };

/** Every environment that's opened and closed, outer ones first. The document itself isn't one. */
export function findBlocks(source: string): Block[] {
  if (cache.source === source) return cache.blocks;
  const open: Array<{ env: string; from: number }> = [];
  const out: Block[] = [];
  for (const m of masked(source).matchAll(/\\(begin|end)\s*\{([^{}]+)\}/g)) {
    if (m[1] === "begin") open.push({ env: m[2], from: m.index });
    else {
      const at = open.findLastIndex((o) => o.env === m[2]);
      if (at < 0) continue;
      const [start] = open.splice(at);
      if (m[2] !== "document") out.push({ ...start, to: m.index + m[0].length });
    }
  }
  // Listings are blanked out above, so find them on their own.
  for (const m of source.matchAll(/\\begin\s*\{(verbatim\*?|Verbatim|lstlisting|minted)\}[\s\S]*?\\end\s*\{\1\}/g)) {
    if (uncommented(source.slice(lineStart(source, m.index), m.index + 1)).endsWith("\\")) out.push({ env: m[1], from: m.index, to: m.index + m[0].length });
  }
  out.sort((a, b) => a.from - b.from || b.to - a.to);
  cache.source = source;
  cache.blocks = out;
  return out;
}

const lineStart = (text: string, at: number) => text.lastIndexOf("\n", at - 1) + 1;
const lineEnd = (text: string, at: number) => {
  const end = text.indexOf("\n", at);
  return end < 0 ? text.length : end;
};
export const lineOf = (text: string, at: number) => text.slice(0, at).split("\n").length;

/** The environments around a position, outermost first. Anywhere on their first and last lines counts. */
export function blocksAt(source: string, at: number): Block[] {
  return findBlocks(source).filter((b) => lineStart(source, b.from) <= at && at <= lineEnd(source, b.to));
}

/** The outermost block around the cursor worth offering the tools for. */
export const offeredBlock = (source: string, at: number): Block | null => blocksAt(source, at).find((b) => OFFERED.test(b.env)) ?? null;

/** A selection without the blank space around it, grown until it cuts through no word, environment or group. */
export function wholeRange(source: string, range: Range): Range {
  let { from, to } = range;
  while (from < to && /\s/.test(source[from])) from++;
  while (to > from && /\s/.test(source[to - 1])) to--;
  const word = /[\p{L}\p{M}\p{N}]/u;
  if (from < to) {
    while (from > 0 && word.test(source[from]) && word.test(source[from - 1])) from--;
    if (from > 0 && source[from - 1] === "\\" && /[A-Za-z]/.test(source[from])) from--;
    while (to < source.length && word.test(source[to - 1]) && word.test(source[to])) to++;
  }
  const plain = masked(source);
  const groups: Range[] = [];
  const stack: number[] = [];
  for (let i = 0; i < plain.length; i++) {
    if (plain[i] === "\\") i++;
    else if (plain[i] === "{") stack.push(i);
    else if (plain[i] === "}" && stack.length) groups.push({ from: stack.pop()!, to: i + 1 });
  }
  const pieces = [...findBlocks(source), ...groups];
  for (let grown = true; grown; ) {
    grown = false;
    for (const p of pieces) {
      const cut = (p.from < from && p.to > from && p.to <= to) || (p.from >= from && p.from < to && p.to > to) ||
        // One end inside the \begin{...} or \end{...} itself.
        ("env" in p && ((from > p.from && from < p.from + 7 && to >= p.to) || (from <= p.from && to < p.to && to > p.from)));
      if (!cut) continue;
      from = Math.min(from, p.from);
      to = Math.max(to, p.to);
      grown = true;
    }
  }
  return { from, to };
}

// ---- Resizing ----------------------------------------------------------

export interface Target extends Range {
  kind: "box" | "image";
  /** What it is, in words. */
  name: string;
  /** Its size now, as a share of the column width, when it's set that way. */
  percent: number | null;
  /** The box already around it. */
  box: Range | null;
  /** Text that has to be set as a paragraph inside the box. */
  paragraph: boolean;
}

export type Found = { target: Target; problem: "" } | { target: null; problem: string };

const no = (problem: string): Found => ({ target: null, problem });

/** Images, drawings and tables in a range that aren't inside one another. */
function bodiesIn(source: string, range: Range): Array<Range & { name: string }> {
  const plain = masked(source);
  const inside = (b: Range) => b.from >= range.from && b.to <= range.to;
  const out: Array<Range & { name: string }> = findBlocks(source).filter((b) => BODIES.test(b.env) && inside(b)).map((b) => ({ from: b.from, to: b.to, name: b.env }));
  for (const m of plain.slice(range.from, range.to).matchAll(/\\(includegraphics\*?|input)\s*(?:\[[^\]]*\])?\s*\{[^{}]*\}/g)) {
    out.push({ from: range.from + m.index, to: range.from + m.index + m[0].length, name: m[1] === "input" ? "input" : "image" });
  }
  return out.filter((b) => !out.some((o) => o !== b && o.from <= b.from && o.to >= b.to));
}

/** Why text can't go in a box, or "". A box holds one thing: no floats, captions, headings or listings. */
export function boxProblem(text: string): string {
  if (VERBATIM.test(text)) return "Code listings can't be resized. Set a smaller font for them instead.";
  const plain = masked(text);
  if (/\\begin\s*\{longtable\}/.test(plain)) return "A longtable runs over pages, so it can't be resized.";
  if (/\\(caption|label|part|chapter|(?:sub)*section)(?![A-Za-z])/.test(plain) || findBlocks(text).some((b) => HOLDERS.test(b.env) && !/^(minipage|center)$/.test(b.env))) {
    return "Captions, labels, headings and whole figures can't go in a box, only what's inside them.";
  }
  return "";
}

const NAMES: Record<string, string> = { image: "image", input: "included file", tikzpicture: "TikZ drawing", circuitikz: "circuit" };
const nameOf = (env: string) => NAMES[env] ?? (/^tabular/.test(env) ? "table" : env);

/** The box right around a range, when there is one. */
function boxAround(source: string, r: Range): { box: Range; width: string } | null {
  const plain = masked(source);
  const m = /\\(?:resizebox\*?\s*\{([^{}]*)\}\s*\{[^{}]*\}|scalebox\s*\{[^{}]*\})\s*\{\s*$/.exec(plain.slice(0, r.from));
  const close = m && /^\s*\}/.exec(plain.slice(r.to));
  return m && close ? { box: { from: m.index, to: r.to + close[0].length }, width: m[1] ?? "" } : null;
}

function percentOf(width: string): number | null {
  const m = /^\s*([\d.]*)\s*\\(?:linewidth|textwidth|columnwidth)\s*$/.exec(width);
  return m ? Math.round((m[1] ? Number(m[1]) : 1) * 100) : null;
}

const optionsOf = (text: string) => /^\\includegraphics\*?\s*\[([^\]]*)\]/.exec(text)?.[1] ?? "";
/** Split options at commas outside braces. */
const splitOptions = (text: string) => text.match(/(?:\{[^{}]*\}|[^,{}])+/g)?.map((o) => o.trim()).filter(Boolean) ?? [];

function targetFor(source: string, body: Range & { name: string }): Found {
  const around = boxAround(source, body);
  if (body.name === "image" && !around) {
    const width = splitOptions(optionsOf(source.slice(body.from, body.to))).find((o) => /^width\s*=/.test(o));
    return { target: { from: body.from, to: body.to, kind: "image", name: "image", percent: width ? percentOf(width.replace(/^width\s*=/, "")) : null, box: null, paragraph: false }, problem: "" };
  }
  return { target: { from: body.from, to: body.to, kind: "box", name: nameOf(body.name), percent: around ? percentOf(around.width) : null, box: around?.box ?? null, paragraph: false }, problem: "" };
}

/** What resizing at the cursor, or with a selection, should change. */
export function resizeTarget(source: string, range: Range): Found {
  if (range.from !== range.to) {
    const whole = wholeRange(source, range);
    const text = masked(source).slice(whole.from, whole.to);
    if (!text.trim()) return no("There's nothing selected to resize.");
    if (/\\begin\s*\{(longtable|document)\}/.test(text)) return no(`A ${text.includes("longtable") ? "longtable runs over pages, so it" : "whole document"} can't be resized.`);
    const bodies = bodiesIn(source, whole);
    const only = bodies.length === 1 ? bodies[0] : null;
    if (only && only.from === whole.from && only.to === whole.to) return targetFor(source, only);
    // The selection is a box already.
    if (only && boxAround(source, only)?.box.from === whole.from) return targetFor(source, only);
    const holds = findBlocks(source).some((b) => HOLDERS.test(b.env) && b.env !== "minipage" && b.env !== "center" && b.from >= whole.from && b.to <= whole.to);
    if (holds || /\\(caption|label|centering|Description)(?![A-Za-z])/.test(text)) return only ? targetFor(source, only) : several(bodies.length);
    const problem = boxProblem(source.slice(whole.from, whole.to));
    if (problem) return no(problem);
    const name = "selection";
    const paragraph = /\n|\\begin\s*\{(?!tikzpicture|tabular)/.test(text) || text.length > 80;
    return { target: { ...whole, kind: "box", name, percent: null, box: null, paragraph }, problem: "" };
  }
  const chain = blocksAt(source, range.from);
  if (chain.some((b) => b.env === "longtable")) return no("A longtable runs over pages, so it can't be resized.");
  const body = chain.find((b) => BODIES.test(b.env));
  if (body) return targetFor(source, { ...body, name: body.env });
  const line = { from: lineStart(source, range.from), to: lineEnd(source, range.from) };
  const here = bodiesIn(source, line);
  const under = here.find((b) => b.from <= range.from && range.from <= b.to) ?? (here.length === 1 ? here[0] : null);
  if (under) return targetFor(source, under);
  const holder = chain.findLast((b) => HOLDERS.test(b.env));
  if (!holder) return no("Put the cursor in a figure, table, drawing or image, or select what to resize.");
  const bodies = bodiesIn(source, holder);
  return bodies.length === 1 ? targetFor(source, bodies[0]) : several(bodies.length);
}

const several = (n: number): Found => no(n ? `There are ${n} things to resize here. Put the cursor in one of them.` : "There's no image, table or drawing here to resize.");

const indentAt = (source: string, at: number) => /^[ \t]*/.exec(source.slice(lineStart(source, at)))![0];
const shiftLines = (text: string, by: string) => text.replace(/\n(?=[^\n])/g, `\n${by}`);

/** \linewidth, or a share of it. */
export const widthText = (percent: number) => (percent === 100 ? "" : String(Number((percent / 100).toFixed(2)))) + "\\linewidth";

/** `inside` in a box: the command before it, its contents on lines of their own. */
export function boxed(source: string, r: Range, command: string, paragraph = false): string {
  const indent = indentAt(source, r.from);
  let inside = shiftLines(source.slice(r.from, r.to), "  ");
  if (paragraph) inside = `\\begin{minipage}{\\linewidth}\n${indent}    ${shiftLines(inside, "  ")}\n${indent}  \\end{minipage}`;
  // A % keeps the line break from adding a space, unless the last line has a comment already.
  const last = inside.slice(inside.lastIndexOf("\n") + 1);
  const end = masked(last) === last ? "%" : "";
  return `${command}{%\n${indent}  ${inside}${end}\n${indent}}`;
}

/** The source with the target set to a share of the column width, or its own size for null. */
export function resize(source: string, t: Target, percent: number | null): { source: string; at: number } {
  const put = (r: Range, text: string) => ({ source: source.slice(0, r.from) + text + source.slice(r.to), at: r.from });
  if (t.kind === "image") {
    const text = source.slice(t.from, t.to);
    const kept = splitOptions(optionsOf(text)).filter((o) => !/^(width|height|totalheight|scale|keepaspectratio)\b/.test(o));
    const options = percent === null ? kept : [`width=${widthText(percent)}`, ...kept];
    const star = text.startsWith("\\includegraphics*") ? "*" : "";
    const file = text.slice(text.lastIndexOf("{"));
    return put(t, `\\includegraphics${star}${options.length ? `[${options.join(", ")}]` : ""}${file}`);
  }
  if (t.box) {
    // Already in a box: change its width, or take it off.
    if (percent !== null) {
      const head = source.slice(t.box.from, t.from).replace(/^\\(?:resizebox(\*?)\s*\{[^{}]*\}|scalebox\s*\{[^{}]*\})/, (all, star = "") => `\\resizebox${star}{${widthText(percent)}}${all.startsWith("\\scalebox") ? "{!}" : ""}`);
      return put({ from: t.box.from, to: t.from }, head);
    }
    const extra = indentAt(source, t.from).length - indentAt(source, t.box.from).length;
    const inner = source.slice(t.from, t.to);
    return put(t.box, extra > 0 ? inner.replace(new RegExp(`\\n[ \\t]{1,${extra}}`, "g"), "\n") : inner);
  }
  return put(t, boxed(source, t, percent === null ? "" : `\\resizebox{${widthText(percent)}}{!}`, t.paragraph));
}

/**
 * The block right after the cursor that \resizebox typed there is meant for: the rest of the
 * line, or the next line when the command has a line to itself. For a figure, what's in it.
 */
export function blockAfter(source: string, from: number, to: number): Target | null {
  const t = bodyAfter(source, from, to);
  return t && !t.box && !boxProblem(source.slice(t.from, t.to)) ? t : null;
}

function bodyAfter(source: string, from: number, to: number): Target | null {
  const alone = /^[ \t]*$/.test(source.slice(lineStart(source, from), from));
  const gap = (alone ? /^[ \t]*(?:\n[ \t]*)?/ : /^[ \t]*/).exec(source.slice(to))![0].length;
  const at = to + gap;
  const block = findBlocks(source).find((b) => b.from === at);
  if (block && BODIES.test(block.env)) return targetFor(source, { ...block, name: block.env }).target;
  if (block && HOLDERS.test(block.env)) {
    const bodies = bodiesIn(source, block);
    return bodies.length === 1 ? targetFor(source, bodies[0]).target : null;
  }
  const next = bodiesIn(source, { from: at, to: lineEnd(source, at) }).find((b) => b.from === at);
  return next ? targetFor(source, next).target : null;
}

// ---- Moving to a file --------------------------------------------------

export interface Part extends Range {
  name: string;
  lines: [number, number];
}

const part = (source: string, r: Range, name: string): Part => ({ from: r.from, to: r.to, name, lines: [lineOf(source, r.from), lineOf(source, r.to)] });

/** What could be moved from here: the selection, or the environments around the cursor. */
export function movableParts(source: string, range: Range): Part[] {
  if (range.from !== range.to) {
    const whole = wholeRange(source, range);
    return whole.from === whole.to ? [] : [part(source, whole, "Selection")];
  }
  return blocksAt(source, range.from).filter((b) => b.env !== "document").map((b) => part(source, b, b.env));
}

/** Why a part can't be moved, or "". */
export function moveProblem(source: string, p: Range): string {
  const text = masked(source).slice(p.from, p.to);
  if (/\\(begin|end)\s*\{document\}|\\documentclass(?![A-Za-z])/.test(text)) return "The part with \\documentclass or \\begin{document} has to stay in the main document.";
  return "";
}

const FOLDERS: Array<[RegExp, string[]]> = [
  [/^\\begin\s*\{(tikzpicture|circuitikz|forest)\}/, ["tikz", "figures", "figs", "fig"]],
  [/^\\begin\s*\{(table\*?|tabular[*xy]?|longtable|wraptable|sidewaystable)\}/, ["tables", "table", "tabs", "tab"]],
  [/^\\begin\s*\{(figure\*?|wrapfigure|sidewaysfigure|teaserfigure)\}/, ["figures", "figure", "figs", "fig"]],
  [/^\\(chapter|section|subsection)\b/, ["sections", "chapters", "sec"]],
];

/** Why a path can't be used for a .tex file read with \\input, or "". */
export function pathProblem(path: string): string {
  if (!path.trim()) return "Give the file a name.";
  if (/[\s#$%&{}~^\\:*?"<>|]/.test(path.trim())) return "TeX needs a name without spaces or # $ % & { } ~ ^ \\ : * ? \" < > |.";
  if (path.split("/").some((p) => !p || p.startsWith("."))) return "Folder and file names can't be empty or start with a dot.";
  return "";
}

const slug = (text: string) => text.toLowerCase().replace(/\\[a-z]+/g, " ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").split("-").slice(0, 6).join("-");

/** A free path for a part, in the kind of folder the project already uses, named by its label or title. */
export function suggestPath(text: string, files: string[]): string {
  const plain = masked(text).trim();
  const folders = FOLDERS.find(([re]) => re.test(plain))?.[1] ?? [];
  const used = new Set(files.filter((f) => f.includes("/")).map((f) => f.slice(0, f.lastIndexOf("/"))));
  const folder = folders.find((f) => used.has(f)) ?? folders[0] ?? "";
  const label = /\\label\s*\{([^{}]+)\}/.exec(plain)?.[1].replace(/^[a-z]+:/i, "");
  const title = /\\(?:chapter|section|subsection)\*?\s*\{([^{}]+)\}/.exec(plain)?.[1];
  const caption = /\\caption\s*(?:\[[^\]]*\])?\s*\{([^{}]+)/.exec(plain)?.[1];
  const env = /^\\begin\s*\{([a-z]+)/.exec(plain)?.[1];
  const base = slug(title ?? label ?? caption ?? "") || (env === "tikzpicture" ? "drawing" : env) || (/\\(usepackage|(re)?newcommand)\b/.test(plain) ? "preamble" : "part");
  const taken = new Set(files.map((f) => f.toLowerCase()));
  for (let n = 1; ; n++) {
    const path = `${folder ? `${folder}/` : ""}${base}${n > 1 ? `-${n}` : ""}.tex`;
    if (!taken.has(path)) return path;
  }
}

/** Whether a file is read with \input or \include somewhere already. */
export function isIncluded(path: string, sources: string[]): boolean {
  const names = new Set([path, path.replace(/\.tex$/, "")]);
  return sources.some((s) => [...masked(s).matchAll(/\\(?:input|include|subfile)\s*\{([^{}]+)\}/g)].some((m) => names.has(m[1].trim().replace(/^\.\//, ""))));
}

/**
 * Cut a part out. `text` is what goes in the file; `source` has \input{name} in its place, or
 * nothing when `name` is null because the file is read elsewhere.
 */
export function cutOut(source: string, p: Range, name: string | null): { source: string; text: string; line: number } {
  const indent = indentAt(source, p.from);
  let text = source.slice(p.from, p.to);
  // Text inside a listing prints as it is, so its indentation stays.
  if (indent && !VERBATIM.test(text)) text = text.split("\n").map((l, i) => (i && l.startsWith(indent) ? l.slice(indent.length) : l)).join("\n");
  // The file's last line break would print as a space next to a drawing, a table or more text.
  if (/^\S/.test(source.slice(p.to)) || /^\\begin\s*\{(tikzpicture|circuitikz|tabular[*xy]?)\}/.test(text)) text += "%";
  let { from, to } = p;
  if (name === null) {
    // Take the empty line it leaves with it.
    const start = lineStart(source, from);
    const end = lineEnd(source, to);
    if (!source.slice(start, from).trim() && !source.slice(to, end).trim()) [from, to] = [start, Math.min(source.length, end + 1)];
  }
  return { source: source.slice(0, from) + (name === null ? "" : `\\input{${name}}`) + source.slice(to), text: `${text}\n`, line: lineOf(source, p.from) };
}

/** A file with a part added at its end, a blank line between. */
export const appendTo = (file: string, text: string) => (file.trim() ? `${file.trimEnd()}\n\n${text}` : text);


// ---- Side by side ------------------------------------------------------

/** The snippet for two minipages next to each other, filled for the float they're in. */
export function minipages(env: string | null, acm: boolean, count: 1 | 2 = 2): string {
  const figure = !!env && /figure/.test(env);
  const table = !!env && /table/.test(env);
  const kind = table ? "tab" : "fig";
  const inside = [
    ...(figure || table ? ["\\centering"] : []),
    ...(figure ? ["\\includegraphics[width=\\linewidth]{${}}"] : ["${}"]),
    ...(figure || table ? ["\\caption{${}}"] : []),
    ...(figure && acm ? ["\\Description{${}}"] : []),
    ...(figure || table ? [`\\label{${kind}:\${}}`] : []),
  ];
  const width = count === 2 ? "0.48" : "0.5";
  const page = `\\begin{minipage}[t]{\${${width}\\linewidth}}\n${inside.map((l) => `\t${l}`).join("\n")}\n\\end{minipage}`;
  // \hfill on the same line keeps them side by side: a blank line between them would stack them.
  return Array.from({ length: count }, () => page).join("\\hfill\n");
}
