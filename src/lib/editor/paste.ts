/**
 * Text copied from a chat, a terminal or a PDF often comes with a line break wherever its
 * window was too narrow. LaTeX prints it fine, but the source reads badly. This joins those
 * lines again, and leaves every break it isn't sure about.
 */
import { isolateHistory } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { blocksAt } from "../blocks/blocks";
import { uncommented } from "../browser/structure";
import { textChanges } from "./diff";

/** Environments that hold running text. In any other, line breaks may matter. */
const PROSE_ENVS = /^(document|abstract|itemize\*?|enumerate\*?|description|quote|quotation|center|flushleft|flushright|minipage|figure\*?|table\*?|frame|block|theorem|lemma|proposition|corollary|definition|example|remark|proof|acks)$/;
/** Commands that stand on a line of their own. */
const STRUCTURE = /^\\(begin|end|part|chapter|(sub)*section|label|centering|includegraphics|input|include|usepackage|RequirePackage|documentclass|(re)?newcommand|def|let|maketitle|[a-z]*rule|hline|cline|[vh]space|bibliography\w*|title|author|date|newpage|clearpage|Description|\[|\])(?![A-Za-z])/;
/** What starts something new, so the line before it ends there. */
const STARTS = /^(\\(item|caption|(sub)?paragraph|par|noindent)(?![A-Za-z])|[-*+•–]\s|\d{1,3}[.)]\s|#{1,6}\s|>)/;
/** Nobody ends a line on purpose after one of these. */
const DANGLING = /(^|[\s~(])(a|an|the|of|to|in|on|at|by|for|from|with|and|or|is|are|was|were|be|as|its|their|our|this|these|that|than|into|between)$/i;
/** The shortest line width that counts as a window's edge rather than a choice. */
const NARROWEST = 40;

/** Whether a line is running text that could go on from, or into, the next. */
function isProse(line: string): boolean {
  const text = line.trim();
  if (!text || STRUCTURE.test(text) || uncommented(text) !== text) return false;
  if (/\\\\(\*|\[[^\]]*\])?$|\\(newline|linebreak|par)$|\$\$|\\[[\]]|[{;=]$|^[|}\]]|\|$|```/.test(text)) return false;
  if (/(^|[^\\])&/.test(text)) return false;
  // A brace closing something from a line above; \cite{x} at the end is fine.
  if (text.endsWith("}") && (text.match(/\{/g)?.length ?? 0) < text.match(/\}/g)!.length) return false;
  // Wide gaps inside a line are columns or code, not a sentence.
  if (/\S {3,}\S|\t\S/.test(text)) return false;
  const letters = text.replace(/[^\p{L}\p{M}\s.,;:'’"“”()-]/gu, "").length;
  return letters / text.length > 0.7;
}

const midPhrase = (line: string) => !/[.!?:;,…]["'”’)\]}]*$/.test(line.trimEnd());

/** Join lines `from`…`to`, tidying the spaces between words. */
const tidy = (line: string) => line.replace(/[\u00a0\u202f]/g, " ").replace(/[\u200b\u2060\ufeff]/g, "").replace(/(\S) {2,}(?=\S)/g, "$1 ").trim();
const glue = (a: string, b: string) => (/\p{L}-$/u.test(a) && /^\p{Ll}/u.test(b) ? a + b : `${a} ${b}`);

/** Pasted text with the line breaks a narrow window put in taken out. Same text back if there are none. */
export function unwrap(pasted: string): string {
  const lines = pasted.split("\n");
  // Lines of tables, equations, code and drawings stay as they are.
  const open: string[] = [];
  let fence = false;
  const prose = lines.map((line) => {
    const code = uncommented(line);
    if (/^\s*```/.test(line)) fence = !fence;
    const inside = fence || open.some((e) => !PROSE_ENVS.test(e));
    for (const m of code.matchAll(/\\(begin|end)\s*\{([^{}]+)\}|\\([[\]])/g)) {
      if (m[1] === "begin" || m[3] === "[") open.push(m[2] ?? "[");
      else {
        const at = open.lastIndexOf(m[2] ?? "[");
        if (at >= 0) open.splice(at);
      }
    }
    return !inside && isProse(line);
  });
  const out: string[] = [];
  for (let i = 0; i < lines.length; ) {
    let end = i;
    if (prose[i]) while (end + 1 < lines.length && prose[end + 1] && !STARTS.test(lines[end + 1].trim())) end++;
    out.push(...(end > i ? joinBlock(lines.slice(i, end + 1)) : [lines[i]]));
    i = end + 1;
  }
  return out.join("\n");
}

/** One paragraph's lines, joined where a window's edge broke them. */
function joinBlock(lines: string[]): string[] {
  const indent = /^\s*/.exec(lines[0])![0];
  const texts = lines.map(tidy);
  const width = Math.max(...lines.map((l) => l.trim().length));
  // A window breaks a line only when the next word doesn't fit. Marks lost in copying, such as
  // ** around bold text, can make a line look shorter than it was.
  const slack = Math.max(4, width * 0.1);
  const full = (i: number) => texts[i].length + 1 + /^\S*/.exec(texts[i + 1])![0].length + slack > width;
  const breaks = texts.slice(0, -1).map((_, i) => i);
  const mid = breaks.filter((i) => midPhrase(texts[i]));
  const window = width >= NARROWEST && breaks.every(full) && mid.length * 2 >= breaks.length;
  const out = [texts[0]];
  let joined = false;
  for (const i of breaks) {
    if (window || (DANGLING.test(texts[i]) && /^[\p{Ll}\p{Lu}\d$\\(]/u.test(texts[i + 1]))) {
      out[out.length - 1] = glue(out[out.length - 1], texts[i + 1]);
      joined = true;
    } else out.push(texts[i + 1]);
  }
  if (!joined) return lines;
  // Several lines all set in by the same amount came from a window's margin.
  const margin = lines.length > 1 && lines.every((l) => /^\s/.test(l)) && !/^\\item/.test(texts[0]);
  return out.map((l) => (margin ? l : indent + l));
}

/** Whether running text can stand at this place in the document. */
export function takesProse(doc: string, at: number): boolean {
  const line = doc.slice(doc.lastIndexOf("\n", at - 1) + 1, at);
  return uncommented(line) === line && blocksAt(doc, at).every((b) => PROSE_ENVS.test(b.env) || at <= b.from || at >= b.to);
}

/** Tidies what's pasted, as a change of its own: one Undo gives the text back as it was pasted. */
export function tidyPaste(options: { enabled: () => boolean; onTidy: () => void }) {
  // Text copied in the editor has the breaks its writer chose.
  let own = "";
  const remember = (_: Event, view: EditorView) => {
    own = view.state.selection.ranges.map((r) => view.state.sliceDoc(r.from, r.to)).join("\n");
    return false;
  };
  return [
    EditorView.domEventHandlers({ copy: remember, cut: remember }),
    EditorView.updateListener.of((u) => {
      const tr = u.transactions.find((t) => t.isUserEvent("input.paste"));
      if (!tr || !options.enabled()) return;
      const parts: Array<{ from: number; text: string }> = [];
      tr.changes.iterChanges((_a, _b, from, _to, text) => parts.push({ from, text: text.toString() }));
      const [part] = parts;
      if (parts.length !== 1 || !part.text.includes("\n") || part.text === own) return;
      const before = tr.startState;
      if (!takesProse(before.doc.toString(), before.selection.main.from)) return;
      const changes = textChanges(part.text, unwrap(part.text)).map((c) => ({ ...c, from: c.from + part.from, to: c.to + part.from }));
      if (!changes.length) return;
      const { state, view } = u;
      // An update can't start another, so this follows right after it.
      queueMicrotask(() => {
        if (view.state !== state) return;
        view.dispatch({ changes, annotations: isolateHistory.of("full"), userEvent: "input.tidy", scrollIntoView: true });
        options.onTidy();
      });
    }),
  ];
}
