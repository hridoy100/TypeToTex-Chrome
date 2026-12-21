// AI Fix: turn a compile error into a small, checked change to the source.
//
// Everything here is plain logic with no model or TeX in it, so it can be
// tested: known errors with a sure fix (a missing package) are handled by
// rules, other errors become a prompt for a small language model, and its
// reply becomes a change that the compiler then checks.
import type { Diagnostic } from "../api";

/** A proposed change: replace lines `start`..`end` (1-based, inclusive) of `file`, and maybe load a package. */
export interface Proposal {
  file: string;
  start: number;
  end: number;
  /** The lines that were there when the change was made, to notice later edits. */
  original: string[];
  replacement: string[];
  /** A package to load in the main document's preamble, or null. */
  usePackage: string | null;
  explanation: string;
  /** "rule" for built-in fixes, "model" for the language model's. */
  source: "rule" | "model";
}

// ---- Missing packages -------------------------------------------------

/** Commands and the package that defines them, for "Undefined control sequence". */
const COMMAND_PACKAGES: Record<string, string> = {
  includegraphics: "graphicx", graphicspath: "graphicx", rotatebox: "graphicx", scalebox: "graphicx", resizebox: "graphicx",
  text: "amsmath", eqref: "amsmath", dfrac: "amsmath", tfrac: "amsmath", binom: "amsmath", numberwithin: "amsmath", DeclareMathOperator: "amsmath", boldsymbol: "amsmath", intertext: "amsmath", operatorname: "amsmath",
  mathbb: "amssymb", mathfrak: "amssymb", varnothing: "amssymb", leqslant: "amssymb", geqslant: "amssymb", blacksquare: "amssymb", therefore: "amssymb",
  url: "url", href: "hyperref", autoref: "hyperref", hypersetup: "hyperref", texorpdfstring: "hyperref",
  textcolor: "xcolor", color: "xcolor", colorbox: "xcolor", definecolor: "xcolor", rowcolor: "xcolor",
  toprule: "booktabs", midrule: "booktabs", bottomrule: "booktabs", cmidrule: "booktabs",
  multirow: "multirow", cline: "array", arraybackslash: "array",
  SI: "siunitx", si: "siunitx", num: "siunitx", qty: "siunitx", unit: "siunitx",
  tikz: "tikz", usetikzlibrary: "tikz", pgfmathsetmacro: "tikz",
  lipsum: "lipsum", blindtext: "blindtext",
  cref: "cleveref", Cref: "cleveref",
  captionof: "caption", captionsetup: "caption",
  subcaption: "subcaption", subcaptionbox: "subcaption",
  sout: "ulem", uline: "ulem",
  hl: "soul", st: "soul",
  todo: "todonotes", listoftodos: "todonotes",
  mathscr: "mathrsfs", bm: "bm",
  lstinputlisting: "listings", lstset: "listings",
  newgeometry: "geometry", restoregeometry: "geometry",
  FloatBarrier: "placeins",
  citep: "natbib", citet: "natbib",
  addbibresource: "biblatex", printbibliography: "biblatex", parencite: "biblatex", textcite: "biblatex",
  ding: "pifont", checkmark: "amssymb",
  euro: "eurosym", degree: "gensymb", celsius: "gensymb",
  xspace: "xspace", ensuremath: "amsmath",
  newtheorem: "amsthm", theoremstyle: "amsthm", qedhere: "amsthm",
  makecell: "makecell", diagbox: "diagbox",
  setstretch: "setspace", onehalfspacing: "setspace", doublespacing: "setspace",
  cancel: "cancel", bcancel: "cancel",
  enquote: "csquotes",
  pagestyle: "fancyhdr", fancyhead: "fancyhdr", fancyfoot: "fancyhdr",
  pgfplotsset: "pgfplots",
};

/** Environments and the package that defines them, for "Environment … undefined". */
const ENVIRONMENT_PACKAGES: Record<string, string> = {
  align: "amsmath", "align*": "amsmath", gather: "amsmath", "gather*": "amsmath", multline: "amsmath", "multline*": "amsmath", "equation*": "amsmath",
  split: "amsmath", aligned: "amsmath", cases: "amsmath", pmatrix: "amsmath", bmatrix: "amsmath", vmatrix: "amsmath", matrix: "amsmath", "flalign": "amsmath",
  proof: "amsthm",
  tikzpicture: "tikz", axis: "pgfplots",
  lstlisting: "listings",
  subfigure: "subcaption", subtable: "subcaption",
  longtable: "longtable", tabularx: "tabularx", tabulary: "tabulary",
  multicols: "multicol", "multicols*": "multicol",
  algorithm: "algorithm", algorithmic: "algpseudocode",
  wrapfigure: "wrapfig", wraptable: "wrapfig",
  landscape: "pdflscape", spacing: "setspace", comment: "comment",
  adjustbox: "adjustbox", framed: "framed", mdframed: "mdframed", tcolorbox: "tcolorbox",
  minted: "minted", forest: "forest", circuitikz: "circuitikz",
};

/** Packages the document loads with \usepackage or \RequirePackage. */
export function loadedPackages(source: string): string[] {
  const out: string[] = [];
  for (const m of stripComments(source).matchAll(/\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/g)) {
    for (const name of m[1].split(",")) if (name.trim()) out.push(name.trim());
  }
  return out;
}

/** The package that would define what this error says is missing, or null. */
export function missingPackage(d: Diagnostic): string | null {
  const env = /Environment (\S+?) undefined/.exec(d.message);
  if (env) return ENVIRONMENT_PACKAGES[env[1]] ?? null;
  if (/Undefined control sequence/.test(d.message)) {
    const near = /\(near "(.*)"\)\s*$/.exec(d.message)?.[1] ?? "";
    // TeX prints the line up to the point of the error, so the culprit is the last command.
    const cmds = [...near.matchAll(/\\([A-Za-z]+)/g)];
    const last = cmds.at(-1)?.[1];
    return last ? (COMMAND_PACKAGES[last] ?? null) : null;
  }
  return null;
}

/** Packages that provide each other's commands, so loading one counts for the other. */
const PROVIDED_BY: Record<string, string[]> = {
  graphicx: ["graphicx", "graphics"],
  xcolor: ["xcolor", "color"],
  amsmath: ["amsmath", "mathtools"],
  amssymb: ["amssymb", "amsfonts"],
  tikz: ["tikz", "pgfplots", "circuitikz"],
  url: ["url", "hyperref"],
};

/** The source with \usepackage{name} added at the end of the preamble, or null if there's no preamble. */
export function addPackage(source: string, name: string): string | null {
  const lines = source.split("\n");
  const begin = lines.findIndex((l) => /^\s*\\begin\{document\}/.test(l));
  if (begin < 0) return null;
  // After the last \usepackage line in the preamble, else just before \begin{document}.
  let at = begin;
  for (let i = begin - 1; i >= 0; i--) {
    if (/^\s*\\usepackage/.test(lines[i])) {
      at = i + 1;
      break;
    }
  }
  lines.splice(at, 0, `\\usepackage{${name}}`);
  return lines.join("\n");
}

/** A built-in fix for this error that needs no model, or null. */
export function ruleFix(d: Diagnostic, mainFile: string, mainSource: string): Proposal | null {
  const pkg = missingPackage(d);
  if (!pkg) return null;
  const loaded = loadedPackages(mainSource);
  if ((PROVIDED_BY[pkg] ?? [pkg]).some((p) => loaded.includes(p))) return null;
  if (!mainSource.includes("\\begin{document}")) return null;
  return {
    file: mainFile,
    start: 1,
    end: 0,
    original: [],
    replacement: [],
    usePackage: pkg,
    explanation: `This needs the ${pkg} package, which the document doesn't load. Adds \\usepackage{${pkg}} to the preamble.`,
    source: "rule",
  };
}

// ---- Prompting the model ----------------------------------------------

/** Lines around the error that the model is shown and may rewrite. */
export const BEFORE = 5;
export const AFTER = 5;

export interface Excerpt {
  start: number;
  end: number;
  lines: string[];
}

export function excerpt(source: string, line: number, before = BEFORE, after = AFTER): Excerpt {
  const all = source.split("\n");
  const at = Math.min(Math.max(1, line), all.length);
  const start = Math.max(1, at - before);
  const end = Math.min(all.length, at + after);
  return { start, end, lines: all.slice(start - 1, end) };
}

// The reply is plain text with a fenced block, not JSON: LaTeX inside JSON
// strings is easily mangled (\t, \f, \b and \n begin \textbf, \frac, \begin
// and \newline), and small models write a code block more reliably anyway.
export const SYSTEM_PROMPT = `You fix LaTeX compile errors.
You are given an error from the LaTeX log and the lines of the source around it.
Answer in exactly this form:

` + "```latex" + `
<the corrected lines>
` + "```" + `
Explanation: <one short sentence saying what was wrong>
Package: <a package to load with \\usepackage, or none>

Rules:
- In the code block, write the lines you change, and you may include the lines around them unchanged.
- Change as little as possible. Keep the author's wording, spacing and comments.
- Never add \\documentclass, \\begin{document} or a preamble.
- If a package is missing, name it after "Package:" and leave the lines as they are.`;

export function userPrompt(d: Diagnostic, file: string, ex: Excerpt, packages: string[], previous?: { reply: string; error: string }): string {
  const errorLine = ex.lines[(d.line ?? ex.start) - ex.start] ?? "";
  const parts = [
    `Error in ${file}${d.line ? ` at line ${d.line}` : ""}: ${d.message}`,
    `Packages loaded: ${packages.length ? packages.join(", ") : "none"}`,
    `The line TeX stopped at: ${errorLine.trim() || "(an empty line: the cause is usually just above it)"}`,
    `Source, lines ${ex.start} to ${ex.end}:`,
    "```latex",
    ex.lines.join("\n"),
    "```",
  ];
  if (previous) {
    parts.push(`Your previous answer did not work: ${previous.error}`, "Try a different fix.");
  }
  return parts.join("\n");
}

export interface Reply {
  explanation: string;
  /** The corrected lines; may leave out unchanged lines around them. */
  fixed: string;
  package: string;
}

/** Read the model's reply: the first code block, and the Explanation and Package lines. */
export function parseReply(text: string): Reply | null {
  const block = /```[^\n]*\n([\s\S]*?)(?:\n```|$)/.exec(text.replace(/\r\n/g, "\n"));
  if (!block) return null;
  const after = text.slice((block.index ?? 0) + block[0].length);
  const said = /explanation\s*:\s*(.+)/i.exec(after)?.[1] ?? /explanation\s*:\s*(.+)/i.exec(text)?.[1] ?? "";
  // Some models put both answers on one line.
  const explanation = said.replace(/\s*package\s*:.*$/i, "").trim();
  const pkg = /package\s*:\s*\\?(?:usepackage\{)?([A-Za-z][\w-]*)/i.exec(after)?.[1] ?? "";
  return { explanation, fixed: block[1], package: /^none$/i.test(pkg) ? "" : pkg };
}

/** Longest change a model may make, in lines, before it's taken as a rewrite rather than a fix. */
const MAX_CHANGED_LINES = 6;

/** How alike two lines are, 0..1 (edit distance, ignoring the indentation). */
export function similarity(a: string, b: string): number {
  a = a.trim();
  b = b.trim();
  if (a === b) return 1;
  const n = a.length;
  const m = b.length;
  if (!n || !m) return 0;
  let prev = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const row = [i];
    for (let j = 1; j <= m; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return 1 - prev[m] / Math.max(n, m);
}

/** An edited line keeps the original's indentation: models often drop or change it. */
function keepIndent(original: string, edited: string): string {
  const indent = /^\s*/.exec(original)![0];
  return indent + edited.trimStart();
}

/** Two lines this alike are the same line, edited. */
const SAME_LINE = 0.5;
/** Cost of a line the model added or dropped in the middle of what it returned. */
const GAP = 0.6;

type Step = { kind: "same" | "edit"; o: number; f: number } | { kind: "drop"; o: number } | { kind: "add"; f: number };

/**
 * Line up the model's lines with the excerpt. Lines it left out before and
 * after what it returned are context it didn't repeat, not deletions.
 */
export function align(original: string[], fixed: string[]): Step[] {
  const n = original.length;
  const m = fixed.length;
  const NONE = -1e9;
  // score[i][j]: best alignment of original[0..i) with fixed[0..j), where original lines before the first match are free.
  const score = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(NONE));
  const from = Array.from({ length: n + 1 }, () => new Array<string>(m + 1).fill(""));
  for (let i = 0; i <= n; i++) {
    score[i][0] = 0;
    from[i][0] = i ? "skip" : "";
  }
  for (let i = 0; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      let best = NONE;
      let how = "";
      if (i > 0) {
        const sim = similarity(original[i - 1], fixed[j - 1]);
        if (sim >= SAME_LINE && score[i - 1][j - 1] > NONE && score[i - 1][j - 1] + sim > best) {
          best = score[i - 1][j - 1] + sim;
          how = "pair";
        }
        if (score[i - 1][j] > NONE && score[i - 1][j] - GAP > best) {
          best = score[i - 1][j] - GAP;
          how = "drop";
        }
      }
      if (score[i][j - 1] > NONE && score[i][j - 1] - GAP > best) {
        best = score[i][j - 1] - GAP;
        how = "add";
      }
      score[i][j] = best;
      from[i][j] = how;
    }
  }
  // Original lines after the last one the model returned are free too.
  let end = 0;
  for (let i = 1; i <= n; i++) if (score[i][m] > score[end][m]) end = i;
  const steps: Step[] = [];
  let i = end;
  let j = m;
  while (j > 0 || (i > 0 && from[i][j] !== "skip" && from[i][j] !== "")) {
    const how = from[i][j];
    if (how === "pair") {
      steps.push({ kind: original[i - 1] === fixed[j - 1] ? "same" : "edit", o: i - 1, f: j - 1 });
      i--;
      j--;
    } else if (how === "drop") {
      steps.push({ kind: "drop", o: i - 1 });
      i--;
    } else if (how === "add") {
      steps.push({ kind: "add", f: j - 1 });
      j--;
    } else break;
  }
  return steps.reverse();
}

/**
 * Turn a reply into a proposal over the excerpt, narrowed to the lines that
 * actually changed. Null when it changes nothing or far too much.
 */
export function proposalFromReply(reply: Reply, file: string, ex: Excerpt): Proposal | null {
  const fixed = reply.fixed.replace(/\r\n/g, "\n").replace(/^\n+|\n+$/g, "").split("\n");
  const pkg = /^[A-Za-z][\w-]*$/.test(reply.package) ? reply.package : null;
  const steps = fixed.length === 1 && fixed[0] === "" ? [] : align(ex.lines, fixed);
  // Lines that match nothing in the source can't be placed: the reply isn't about these lines.
  if (steps.length && !steps.some((s) => s.kind === "same" || s.kind === "edit")) return null;
  const changed = steps.map((s, k) => (s.kind === "same" ? -1 : k)).filter((k) => k >= 0);
  if (!changed.length) {
    if (!pkg) return null;
    return { file, start: ex.start, end: ex.start - 1, original: [], replacement: [], usePackage: pkg, explanation: reply.explanation || "Suggested fix.", source: "model" };
  }
  const first = changed[0];
  const last = changed[changed.length - 1];
  const span = steps.slice(first, last + 1);
  const original: string[] = [];
  const replacement: string[] = [];
  for (const s of span) {
    if (s.kind !== "add") original.push(ex.lines[s.o]);
    if (s.kind === "edit") replacement.push(keepIndent(ex.lines[s.o], fixed[s.f]));
    else if (s.kind !== "drop") replacement.push(fixed[s.f]);
  }
  // Where the span starts in the excerpt: its first original line, or, for pure additions, before the next one.
  const firstOriginal = span.find((s) => s.kind !== "add") as { o: number } | undefined;
  const nextOriginal = steps.slice(last + 1).find((s) => s.kind !== "add") as { o: number } | undefined;
  const prevOriginal = [...steps.slice(0, first)].reverse().find((s) => s.kind !== "add") as { o: number } | undefined;
  const at = firstOriginal?.o ?? nextOriginal?.o ?? (prevOriginal ? prevOriginal.o + 1 : 0);
  if (original.length > MAX_CHANGED_LINES || replacement.length > MAX_CHANGED_LINES + 2) return null;
  // Anything that would put a preamble into the body is not a fix.
  if (replacement.some((l) => /\\documentclass|\\begin\{document\}/.test(l)) && !original.some((l) => /\\documentclass|\\begin\{document\}/.test(l))) return null;
  return {
    file,
    start: ex.start + at,
    end: ex.start + at + original.length - 1,
    original,
    replacement,
    usePackage: pkg,
    explanation: reply.explanation || "Suggested fix.",
    source: "model",
  };
}

// ---- Applying and judging ---------------------------------------------

/**
 * The files' new text with the proposal applied. `texts` holds the current
 * text of the proposal's file and of the main document. Null if the lines it
 * replaces have changed since, or the package can't be added.
 */
export function applyProposal(p: Proposal, mainFile: string, texts: Record<string, string>): Record<string, string> | null {
  const out: Record<string, string> = {};
  if (p.replacement.length || p.original.length) {
    const lines = (texts[p.file] ?? "").split("\n");
    const now = lines.slice(p.start - 1, p.end);
    if (now.length !== p.original.length || now.some((l, i) => l !== p.original[i])) return null;
    lines.splice(p.start - 1, p.original.length, ...p.replacement);
    out[p.file] = lines.join("\n");
  }
  if (p.usePackage) {
    const main = out[mainFile] ?? texts[mainFile];
    if (main === undefined) return null;
    if (!loadedPackages(main).includes(p.usePackage)) {
      const added = addPackage(main, p.usePackage);
      if (added === null) return null;
      out[mainFile] = added;
    }
  }
  return Object.keys(out).length ? out : null;
}

export type Verdict =
  /** The error is gone and nothing new broke. */
  | { kind: "fixed" }
  /** The error is gone, but TeX now reports other new errors. */
  | { kind: "partial"; errors: Diagnostic[] }
  /** The error is still there. */
  | { kind: "failed"; errors: Diagnostic[] };

/** A message without TeX's "(near …)" context, which changes when the line does. */
const bare = (m: string) => m.replace(/\s*\(near ".*"\)\s*$/, "");
const keyOf = (d: Diagnostic) => `${d.file ?? ""}\n${bare(d.message)}`;

/** How far an error may move and still count as the same one. */
const SAME_PLACE = 3;

/**
 * Compare the errors of the build that failed with those of a check build
 * that has the fix applied. `shift` is how many lines the fix added above the
 * target (a package line in the same file moves everything down by one).
 */
export function judge(target: Diagnostic, before: Diagnostic[], after: Diagnostic[], shift = 0): Verdict {
  const errorsBefore = before.filter((d) => d.severity === "error");
  const errorsAfter = after.filter((d) => d.severity === "error");
  const stillThere = errorsAfter.filter(
    (d) => keyOf(d) === keyOf(target) && (target.line === null || d.line === null || Math.abs(d.line - (target.line + shift)) <= SAME_PLACE),
  );
  if (stillThere.length) return { kind: "failed", errors: stillThere };
  // However far the lines moved, a fix leaves fewer errors of this kind than before.
  const sameKind = (list: Diagnostic[]) => list.filter((d) => keyOf(d) === keyOf(target));
  if (sameKind(errorsAfter).length >= sameKind(errorsBefore).length) return { kind: "failed", errors: sameKind(errorsAfter) };
  // New errors: more of a kind than there were before.
  const counts = new Map<string, number>();
  for (const d of errorsBefore) counts.set(keyOf(d), (counts.get(keyOf(d)) ?? 0) + 1);
  const fresh: Diagnostic[] = [];
  for (const d of errorsAfter) {
    const left = counts.get(keyOf(d)) ?? 0;
    if (left > 0) counts.set(keyOf(d), left - 1);
    else fresh.push(d);
  }
  return fresh.length ? { kind: "partial", errors: fresh } : { kind: "fixed" };
}

/** Lines above the target line that the proposal adds to the target's file. */
export function lineShift(p: Proposal, target: Diagnostic, mainFile: string, before: Record<string, string>, after: Record<string, string>): number {
  if (!target.file || target.line === null) return 0;
  let shift = 0;
  if (p.file === target.file && (p.original.length || p.replacement.length) && p.end < target.line) shift += p.replacement.length - p.original.length;
  if (p.usePackage && target.file === mainFile && after[mainFile] && before[mainFile] !== undefined) {
    // The package line goes into the preamble, above anything in the body.
    const delta = after[mainFile].split("\n").length - before[mainFile].split("\n").length - (p.file === mainFile ? p.replacement.length - p.original.length : 0);
    shift += delta;
  }
  return shift;
}

/** True when the error points somewhere AI Fix can look. */
export const fixable = (d: Diagnostic) => d.severity === "error" && !!d.file && !!d.line;

function stripComments(source: string): string {
  return source.replace(/(^|[^\\])%.*$/gm, "$1");
}
