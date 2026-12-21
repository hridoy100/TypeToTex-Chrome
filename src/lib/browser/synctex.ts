// Jumping between source lines and PDF positions by reading the .synctex file
// TeX writes with -synctex=1. The desktop app runs the `synctex` tool for this;
// a browser can't, so this is a small reader for the same file.
//
// Positions in the file are in scaled points (1/65536 pt) from the page's
// top-left corner, times Unit and Magnification. Boxes: "(" horizontal,
// "[" vertical, "h" void; leaves: "x" current point, "k" kern, "g" glue,
// "$" math. Each record names an input file tag and a source line.
import type { PdfSpot, SourceSpot } from "../api";

interface Box { page: number; tag: number; line: number; x: number; y: number; w: number; h: number; d: number }
interface Leaf { page: number; tag: number; line: number; x: number; y: number; w: number; box: Box | null }

export interface SyncTex {
  /** Input tag → path as TeX saw it. */
  inputs: Map<number, string>;
  boxes: Box[];
  leaves: Leaf[];
}

/** Gunzip a .synctex.gz file. */
export async function gunzip(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

export function parseSyncTex(text: string): SyncTex {
  const inputs = new Map<number, string>();
  const boxes: Box[] = [];
  const leaves: Leaf[] = [];
  let unit = 1, mag = 1000, page = 0;
  const stack: Array<Box | null> = [];
  // Scaled points (times the file's unit) to PDF points (bp).
  const bp = (v: string) => (Number(v) * unit * (mag / 1000) / 65536) * (72 / 72.27);
  const rec = /^([[(hxkg$])(\d+),(\d+):(-?\d+),(-?\d+)(?::(-?\d+)(?:,(-?\d+),(-?\d+))?)?/;

  for (const line of text.split("\n")) {
    if (line.startsWith("Input:")) {
      const m = /^Input:(\d+):(.*)$/.exec(line);
      if (m) inputs.set(Number(m[1]), m[2]);
      continue;
    }
    if (line.startsWith("Unit:")) { unit = Number(line.slice(5)) || 1; continue; }
    if (line.startsWith("Magnification:")) { mag = Number(line.slice(14)) || 1000; continue; }
    const c = line[0];
    if (c === "{") { page = Number(line.slice(1)); stack.length = 0; continue; }
    if (c === "}") { page = 0; continue; }
    if (c === ")" || c === "]") { stack.pop(); continue; }
    if (!page) continue;
    const m = rec.exec(line);
    if (!m) continue;
    const [, kind, tag, ln, x, y, w, h, d] = m;
    const base = { page, tag: Number(tag), line: Number(ln), x: bp(x), y: bp(y) };
    if (kind === "(" || kind === "[" || kind === "h") {
      const box: Box = { ...base, w: bp(w ?? "0"), h: bp(h ?? "0"), d: bp(d ?? "0") };
      boxes.push(box);
      if (kind !== "h") stack.push(kind === "(" ? box : null);
    } else {
      let box: Box | null = null;
      for (let i = stack.length - 1; i >= 0 && !box; i--) box = stack[i];
      leaves.push({ ...base, w: kind === "k" ? bp(w ?? "0") : 0, box });
    }
  }
  return { inputs, boxes, leaves };
}

/** Project-relative path for an input, or null for files outside the project. */
function relative(path: string, projectDir: string): string | null {
  const prefix = projectDir.replace(/\/+$/, "") + "/";
  if (!path.startsWith(prefix)) return null;
  return path.slice(prefix.length).replace(/^(\.\/)+/, "").replace(/\/\.\//g, "/");
}

function tagFor(sync: SyncTex, file: string, projectDir: string): number | null {
  const want = file.replace(/\.tex$/, "");
  for (const [tag, path] of sync.inputs) {
    const rel = relative(path, projectDir);
    if (rel && rel.replace(/\.tex$/, "") === want) return tag;
  }
  return null;
}

/** Source line → area in the PDF (points from the page's top-left). */
export function forward(sync: SyncTex, projectDir: string, file: string, line: number): PdfSpot | null {
  const tag = tagFor(sync, file, projectDir);
  if (tag === null) return null;
  const lines = new Set<number>();
  for (const b of sync.boxes) if (b.tag === tag) lines.add(b.line);
  for (const l of sync.leaves) if (l.tag === tag) lines.add(l.line);
  if (!lines.size) return null;
  // The line itself, or the nearest line that produced output (prefer the next one).
  let best = -1;
  for (const l of lines) {
    const d = Math.abs(l - line) + (l < line ? 0.5 : 0);
    const bd = Math.abs(best - line) + (best < line ? 0.5 : 0);
    if (best < 0 || d < bd) best = l;
  }

  // Character-level records first. TeX credits the end of the previous
  // paragraph to the line that ends it (a \section, say), so a line's records
  // can sit on two baselines; the baseline with the most of them is the line.
  const leaves = sync.leaves.filter((l) => l.tag === tag && l.line === best);
  if (leaves.length) {
    const rows = new Map<string, Leaf[]>();
    for (const l of leaves) {
      const key = `${l.page}:${l.y.toFixed(1)}`;
      rows.set(key, [...(rows.get(key) ?? []), l]);
    }
    let row: Leaf[] = [];
    for (const r of rows.values()) if (r.length > row.length) row = r;
    // The widest box around them is the whole line (inner ones are a section number, a word…).
    let box: Box | null = null;
    for (const l of row) if (l.box && (!box || l.box.w > box.w)) box = l.box;
    const page = row[0].page;
    if (box && box.w > 0) return { page, x: box.x, y: box.y - box.h, width: box.w, height: Math.max(box.h + box.d, 8) };
    const x0 = Math.min(...row.map((l) => l.x));
    const x1 = Math.max(...row.map((l) => l.x + l.w));
    return { page, x: x0, y: row[0].y - 10, width: Math.max(x1 - x0, 20), height: 12 };
  }

  const hboxes = sync.boxes.filter((b) => b.tag === tag && b.line === best && b.w > 0 && b.h + b.d > 0);
  const page = hboxes[0]?.page;
  if (page === undefined) return null;

  // No character records (an empty line box, say): use the line-sized boxes themselves.
  {
    const on = hboxes.filter((b) => b.page === page);
    // Prefer line-sized boxes over the paragraph's enclosing ones.
    const smallest = Math.min(...on.map((b) => b.h + b.d));
    const lineBoxes = on.filter((b) => b.h + b.d <= smallest * 3);
    const x0 = Math.min(...lineBoxes.map((b) => b.x));
    const x1 = Math.max(...lineBoxes.map((b) => b.x + b.w));
    const y0 = Math.min(...lineBoxes.map((b) => b.y - b.h));
    const y1 = Math.max(...lineBoxes.map((b) => b.y + b.d));
    return { page, x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }
}

/** Point in the PDF (points from the page's top-left) → source file and line. */
export function inverse(sync: SyncTex, projectDir: string, page: number, x: number, y: number): SourceSpot | null {
  const toSpot = (tag: number, line: number): SourceSpot | null => {
    const path = sync.inputs.get(tag);
    const file = path ? relative(path, projectDir) : null;
    return file && line > 0 ? { file, line } : null;
  };

  // The smallest horizontal box around the point, then the nearest record in it.
  const around = sync.boxes
    .filter((b) => b.page === page && b.w > 0 && x >= b.x && x <= b.x + b.w && y >= b.y - b.h && y <= b.y + b.d)
    .sort((a, b) => a.w * (a.h + a.d) - b.w * (b.h + b.d));
  for (const box of around) {
    let inside = sync.leaves.filter((l) => l.box === box && toSpot(l.tag, l.line));
    // A line's box, and often its first record, carry the line where the
    // paragraph ended (\par, a blank line, \end{document}); the other records
    // say where the text came from, so they win when there are any.
    const own = inside.filter((l) => l.tag !== box.tag || l.line !== box.line);
    if (own.length) inside = own;
    if (inside.length) {
      const near = inside.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));
      return toSpot(near.tag, near.line);
    }
    const spot = toSpot(box.tag, box.line);
    if (spot) return spot;
  }

  // Nothing around it (a margin or a gap): the nearest record on the page.
  let best: Leaf | Box | null = null;
  let bestD = Infinity;
  for (const r of [...sync.leaves, ...sync.boxes]) {
    if (r.page !== page || !toSpot(r.tag, r.line)) continue;
    const d = Math.hypot((r.x - x) / 2, r.y - y);
    if (d < bestD) { bestD = d; best = r; }
  }
  return best ? toSpot(best.tag, best.line) : null;
}
