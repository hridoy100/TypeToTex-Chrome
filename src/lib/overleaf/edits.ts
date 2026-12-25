// Changes sent to Overleaf's editor. The text there may have moved on since it was read (the
// person or a co-author typing), so each change carries the passage it was made for: the page
// looks the passage up again and refuses the change when it isn't there any more.

/** A few characters replaced, counted from the start of the passage. */
export interface SmallEdit {
  from: number;
  to: number;
  insert: string;
}

export interface PassageChange {
  /** Where the passage was, in characters from the start of the file. */
  at: number;
  /** The passage as it was. */
  before: string;
  edits: SmallEdit[];
}

/** Edits to a source, given in its own positions, as changes to one passage of it. */
export function passageChange(source: string, passage: { from: number; to: number }, edits: SmallEdit[]): PassageChange {
  return {
    at: passage.from,
    before: source.slice(passage.from, passage.to),
    edits: edits.map((e) => ({ from: e.from - passage.from, to: e.to - passage.from, insert: e.insert })),
  };
}

/** The passage with its edits made. */
export function changed({ before, edits }: PassageChange): string {
  return [...edits].sort((a, b) => b.from - a.from).reduce((text, e) => text.slice(0, e.from) + e.insert + text.slice(e.to), before);
}

/** Lines kept around a change, so it's found again in the right place. */
const AROUND = 2;

/** Stretches of lines [from, to) in the old text and what replaces them. */
interface Hunk {
  from: number;
  to: number;
  lines: string[];
}

function compare(a: string[], b: string[]): Hunk[] {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const [n, m] = [a.length - head - tail, b.length - head - tail];

  const hunks: Hunk[] = [];
  if (n * m > 20_000_000) hunks.push({ from: head, to: head + n, lines: b.slice(head, head + m) });
  else {
    // Longest common run of lines, by the usual table.
    const table = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) table[i][j] = a[head + i] === b[head + j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    let [i, j] = [0, 0];
    while (i < n || j < m) {
      if (i < n && j < m && a[head + i] === b[head + j]) {
        i++;
        j++;
        continue;
      }
      const [i0, j0] = [i, j];
      while ((i < n || j < m) && !(i < n && j < m && a[head + i] === b[head + j])) {
        if (j >= m || (i < n && table[i + 1][j] >= table[i][j + 1])) i++;
        else j++;
      }
      hunks.push({ from: head + i0, to: head + i, lines: b.slice(head + j0, head + j) });
    }
  }
  return hunks;
}

/**
 * Where a line of one version of a file is in another: moved by what was added or taken out
 * above it. For a line that was changed itself, the nearest place.
 */
export function sameLine(from: string, to: string, line: number): number {
  if (from === to) return line;
  let shift = 0;
  for (const h of compare(from.split("\n"), to.split("\n"))) {
    if (line <= h.from) break;
    if (line <= h.to) return Math.max(1, h.from + shift + Math.min(line - h.from, h.lines.length));
    shift += h.lines.length - (h.to - h.from);
  }
  return line + shift;
}

/**
 * The text with one unfinished change left out: the last one at or before the line TeX
 * complained about (it often notices late), else the one at the cursor. Other changes stay.
 */
export function holdBack(good: string, text: string, errorLine: number | null, cursorLine: number): string {
  const a = good.split("\n");
  const b = text.split("\n");
  let shift = 0;
  const hunks = compare(a, b).map((h) => {
    const first = h.from + shift; // counted from 0, in the new text
    shift += h.lines.length - (h.to - h.from);
    return { ...h, first };
  });
  if (!hunks.length) return text;
  const at = (line: number) => hunks.findLast((h) => h.first < line);
  const bad = (errorLine !== null && at(errorLine)) || at(cursorLine) || hunks[0];
  b.splice(bad.first, bad.lines.length, ...a.slice(bad.from, bad.to));
  return b.join("\n");
}

/** The differences between two versions of a file, line by line, each with a little of what's around it. */
export function lineChanges(old: string, next: string): PassageChange[] {
  if (old === next) return [];
  const a = old.split("\n");
  // Those whose surroundings would overlap become one.
  const hunks = compare(a, next.split("\n")).reduce<Hunk[]>((out, h) => {
    const last = out.at(-1);
    if (last && h.from - last.to <= 2 * AROUND) {
      last.lines.push(...a.slice(last.to, h.from), ...h.lines);
      last.to = h.to;
    } else out.push(h);
    return out;
  }, []);

  const starts = [0];
  for (const line of a) starts.push(starts.at(-1)! + line.length + 1);
  return hunks.map((h) => {
    const first = Math.max(0, h.from - AROUND);
    const end = Math.min(a.length, h.to + AROUND);
    const before = a.slice(first, end).join("\n");
    const after = [...a.slice(first, h.from), ...h.lines, ...a.slice(h.to, end)].join("\n");
    // Only the characters that differ.
    let from = 0;
    while (from < before.length && from < after.length && before[from] === after[from]) from++;
    let same = 0;
    while (same < before.length - from && same < after.length - from && before[before.length - 1 - same] === after[after.length - 1 - same]) same++;
    return { at: starts[first], before, edits: [{ from, to: before.length - same, insert: after.slice(from, after.length - same) }] };
  });
}
