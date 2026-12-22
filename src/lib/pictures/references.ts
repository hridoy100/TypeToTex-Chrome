// Which images a project's documents show, found as TeX finds them, and the documents with
// those images' PDF versions in their place.
import { uncommented } from "../browser/structure";

export const isImage = (path: string) => /\.(png|jpe?g)$/i.test(path);

/** What \includegraphics tries, in order, for a name without an extension. */
const TRIED = [".pdf", ".png", ".jpg", ".jpeg", ".PDF", ".PNG", ".JPG", ".JPEG"];

export interface Use {
  /** The document, and where the image's name stands in it. */
  file: string;
  from: number;
  to: number;
  line: number;
  name: string;
  image: string;
}

/** The source with its comments blanked out; every character keeps its place. */
const plain = (source: string) => source.split("\n").map((l) => uncommented(l).padEnd(l.length)).join("\n");

function normalize(path: string): string {
  const out: string[] = [];
  for (const part of path.split("/")) {
    if (part === ".." && out.length) out.pop();
    else if (part && part !== ".") out.push(part);
  }
  return out.join("/");
}

/** Every PNG or JPEG shown with \includegraphics. */
export function imageUses(texts: Record<string, string>, main: string | null, files: string[]): Use[] {
  const known = new Set(files);
  const sources = Object.entries(texts).map(([file, text]) => [file, plain(text)] as const);
  const base = main?.includes("/") ? main.slice(0, main.lastIndexOf("/") + 1) : "";
  const folders = sources.flatMap(([, text]) => [...text.matchAll(/\\graphicspath\s*\{((?:\s*\{[^{}]*\})*)\s*\}/g)].flatMap((m) => [...m[1].matchAll(/\{([^{}]*)\}/g)].map((x) => x[1].trim())));
  const places = ["", ...folders].flatMap((f) => (base ? [f, base + f] : [f]));
  const out: Use[] = [];
  for (const [file, text] of sources) {
    for (const m of text.matchAll(/(\\includegraphics\s*\*?\s*(?:\[(?:[^\][{}]|\{[^{}]*\})*\]\s*)*\{\s*)([^{}]+?)\s*\}/g)) {
      const name = m[2];
      const tries = /\.(pdf|png|jpe?g|eps|svg|mps)$/i.test(name) ? [name] : TRIED.map((e) => name + e);
      const image = places.flatMap((p) => tries.map((t) => normalize(p + (p && !p.endsWith("/") ? "/" : "") + t))).find((p) => known.has(p));
      if (!image || !isImage(image)) continue;
      const from = m.index + m[1].length;
      out.push({ file, from, to: from + name.length, line: text.slice(0, from).split("\n").length, name, image });
    }
  }
  return out;
}

/** The name for an image's PDF: the same, or with a number when that's taken. */
export function pdfName(image: string, taken: (path: string) => boolean): string {
  const stem = image.replace(/\.[^.]+$/, "");
  let name = `${stem}.pdf`;
  for (let n = 1; taken(name); n++) name = `${stem}-${n}.pdf`;
  return name;
}

/** The documents that change when images are swapped for the PDFs in `pdfs`. */
export function withPdfs(texts: Record<string, string>, uses: Use[], pdfs: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const u of [...uses].sort((a, b) => b.from - a.from)) {
    const pdf = pdfs[u.image];
    if (!pdf) continue;
    const dir = u.name.slice(0, u.name.lastIndexOf("/") + 1);
    const file = pdf.slice(pdf.lastIndexOf("/") + 1);
    const bare = !/\.(png|jpe?g)$/i.test(u.name);
    // Without an extension, TeX takes the PDF by itself when it has the same name.
    if (bare && file === `${u.name.slice(dir.length)}.pdf`) continue;
    const text = out[u.file] ?? texts[u.file];
    out[u.file] = text.slice(0, u.from) + dir + file + text.slice(u.to);
  }
  return out;
}
