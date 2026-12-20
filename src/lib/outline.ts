// Document outline: sectioning commands in a file, with their nesting level.

export interface OutlineItem {
  level: number; // 0 = part, 1 = chapter, 2 = section, ...
  title: string;
  line: number; // 1-based
}

const LEVELS: Record<string, number> = {
  part: 0, chapter: 1, section: 2, subsection: 3, subsubsection: 4, paragraph: 5,
};

const HEADING = /\\(part|chapter|section|subsection|subsubsection|paragraph)\*?\s*(?:\[[^\]]*\])?\s*\{/g;

/** Read a balanced {...} group starting just after its opening brace. */
function readGroup(text: string, start: number): string | null {
  let depth = 1;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === "\\") { i++; continue; }
    if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return text.slice(start, i);
    else if (c === "\n" && text[i + 1] === "\n") return null; // runaway argument
  }
  return null;
}

/** Make a heading readable: drop simple formatting commands and extra spaces. */
function tidy(title: string): string {
  return title
    .replace(/\\(textbf|textit|emph|texttt|textsc|mbox)\s*\{([^{}]*)\}/g, "$2")
    .replace(/~/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function outline(text: string): OutlineItem[] {
  // Blank out comments so commented-out headings are ignored, keeping offsets intact.
  const code = text.replace(/(^|[^\\])%.*$/gm, (m, pre: string) => pre + " ".repeat(m.length - pre.length));
  const items: OutlineItem[] = [];
  for (const m of code.matchAll(HEADING)) {
    const body = readGroup(code, m.index! + m[0].length);
    if (body === null) continue;
    const line = code.slice(0, m.index).split("\n").length;
    items.push({ level: LEVELS[m[1]], title: tidy(body) || "(untitled)", line });
  }
  return items;
}
