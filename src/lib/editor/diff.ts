/** One replacement in a text, as character offsets into the old text. */
export interface TextChange {
  from: number;
  to: number;
  insert: string;
}

/** Above this many line pairs between the first and last difference, the middle is replaced as one block. */
const MAX_PAIRS = 4_000_000;

/**
 * The edits turning `before` into `after`, one per changed run of lines, so that an editor
 * applying them keeps the cursor and scroll position wherever the text didn't change.
 * Empty when the texts are equal.
 */
export function textChanges(before: string, after: string): TextChange[] {
  if (before === after) return [];
  const a = before.split("\n");
  const b = after.split("\n");
  // Offsets of each old line's start.
  const offset: number[] = [0];
  for (const line of a) offset.push(offset[offset.length - 1] + line.length + 1);

  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }

  // Pairs of equal lines in the middle, by longest common subsequence.
  const n = endA - start;
  const m = endB - start;
  const same: Array<[number, number]> = [];
  if (n > 0 && m > 0 && n * m <= MAX_PAIRS) {
    const lcs = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lcs[i][j] = a[start + i] === b[start + j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (a[start + i] === b[start + j]) {
        same.push([start + i, start + j]);
        i++;
        j++;
      } else if (lcs[i + 1][j] >= lcs[i][j + 1]) i++;
      else j++;
    }
  }
  same.push([endA, endB]);

  // Each gap between equal lines is one change: old lines [i, nextI) become new lines [j, nextJ).
  const changes: TextChange[] = [];
  let i = start;
  let j = start;
  for (const [nextI, nextJ] of same) {
    if (nextI > i || nextJ > j) changes.push(lineChange(a, b, offset, i, nextI, j, nextJ));
    i = nextI + 1;
    j = nextJ + 1;
  }
  return changes;
}

function lineChange(a: string[], b: string[], offset: number[], i: number, endI: number, j: number, endJ: number): TextChange {
  const inserted = b.slice(j, endJ);
  if (endI > i && endJ === j) {
    // Pure deletion: take the lines out with one of their line breaks.
    return endI < a.length ? { from: offset[i], to: offset[endI], insert: "" } : { from: Math.max(0, offset[i] - 1), to: offset[endI] - 1, insert: "" };
  }
  if (endI > i) {
    // Replace whole old lines, without their final line break.
    return { from: offset[i], to: offset[endI] - 1, insert: inserted.join("\n") };
  }
  // Pure insertion: new lines before old line i, or after the last line.
  if (i < a.length) return { from: offset[i], to: offset[i], insert: inserted.join("\n") + "\n" };
  return { from: offset[i] - 1, to: offset[i] - 1, insert: "\n" + inserted.join("\n") };
}
