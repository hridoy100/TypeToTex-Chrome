// "Convert images to PDF": PNG and JPEG files get a PDF beside them, and the documents that
// show them use it, once TeX agrees. The images themselves stay.
import { api } from "../api";
import { app } from "../store.svelte";
import { newErrors } from "../newErrors";
import { imagePdf, imageSize } from "./imagePdf";
import { imageUses, isImage, pdfName, withPdfs, type Use } from "./references";

export interface Item {
  image: string;
  on: boolean;
  uses: Use[];
  size: { width: number; height: number } | null;
  problem: string;
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
const read = async (path: string) => new Uint8Array(await api.readBinary(path));

/** An image's PDF and the name for it; `fresh` is false when the project has that very PDF already. */
async function pdfFor(image: string, upright: boolean, files: string[], made: Record<string, unknown> = {}) {
  const pdf = await imagePdf(await read(image), upright);
  const taken = new Set([...files, ...Object.keys(made)].map((f) => f.toLowerCase()));
  const name = pdfName(image, (p) => taken.has(p.toLowerCase()));
  // Converted before: use that one again.
  for (let n = 0, stem = image.replace(/\.[^.]+$/, ""); ; n++) {
    const old = n ? `${stem}-${n}.pdf` : `${stem}.pdf`;
    if (old === name) return { name, pdf, fresh: true };
    if (files.includes(old) && !(old in made) && same(await read(old), pdf)) return { name: old, pdf, fresh: false };
  }
}

/** PDF versions of newly added images. Gives how many were made, and the names of those that couldn't be. */
export async function convertAdded(paths: string[]): Promise<{ made: number; failed: string[] }> {
  let made = 0;
  const failed: string[] = [];
  for (const image of paths.filter(isImage)) {
    try {
      const { name, pdf, fresh } = await pdfFor(image, true, app.filePaths());
      if (!fresh) continue;
      await api.writeBinary(name, new Blob([pdf as BlobPart]));
      await app.refreshTree();
      made++;
    } catch {
      failed.push(image);
    }
  }
  return { made, failed };
}

class Converter {
  isOpen = $state(false);
  items = $state<Item[]>([]);
  loading = $state(false);
  busy = $state("");
  problem = $state("");
  private texts: Record<string, string> = {};
  private seq = 0;

  get chosen() {
    return this.items.filter((i) => i.on && !i.problem);
  }

  /** Show the project's images, or only `one`. */
  async open(one: string | null = null) {
    this.close();
    const seq = ++this.seq;
    this.isOpen = this.loading = true;
    const files = app.filePaths();
    try {
      await app.saveAll();
      this.texts = {};
      for (const f of files.filter((f) => f.endsWith(".tex"))) this.texts[f] = await app.textOf(f);
      const uses = imageUses(this.texts, app.mainFile, files);
      for (const image of files.filter((f) => isImage(f) && (!one || f === one))) {
        const own = uses.filter((u) => u.image === image);
        // An image nothing shows, with a PDF beside it, has been converted.
        if (!one && !own.length && files.includes(pdfName(image, () => false))) continue;
        const item: Item = { image, on: own.length > 0 || !!one, uses: own, size: null, problem: "" };
        try {
          item.size = imageSize(await read(image));
        } catch (e) {
          item.problem = e instanceof Error ? e.message : String(e);
        }
        if (seq !== this.seq) return;
        this.items.push(item);
      }
    } catch (e) {
      if (seq === this.seq) this.problem = e instanceof Error ? e.message : String(e);
    } finally {
      if (seq === this.seq) this.loading = false;
    }
  }

  all(on: boolean) {
    for (const i of this.items) i.on = on;
  }

  async convert() {
    const seq = this.seq;
    const main = app.mainFile;
    const chosen = $state.snapshot(this.chosen) as Item[];
    if (this.busy || !chosen.length) return;
    this.problem = "";
    try {
      const files = app.filePaths();
      const names: Record<string, string> = {};
      const made: Record<string, Uint8Array> = {};
      for (const [i, item] of chosen.entries()) {
        this.busy = `Converting ${i + 1} of ${chosen.length}…`;
        // Shown in a document, a sideways photo stays as TeX has it.
        const { name, pdf, fresh } = await pdfFor(item.image, !item.uses.length, files, made);
        if (seq !== this.seq) return;
        names[item.image] = name;
        if (fresh) made[name] = pdf;
      }
      const changes = withPdfs(this.texts, chosen.flatMap((i) => i.uses), names);
      if (main && chosen.some((i) => i.uses.length)) {
        this.busy = "Checking the document with TeX…";
        const errors = await newErrors(main, this.texts, { ...changes, ...made });
        if (seq !== this.seq) return;
        if (errors.length) return void (this.problem = `Nothing was changed. With the PDFs, TeX reports: ${errors[0].message}`);
      }
      for (const [f, text] of Object.entries(this.texts)) if (f in changes && (await app.textOf(f)) !== text) return void (this.problem = "The document changed while this was open. Close this and try again.");
      this.busy = "Saving…";
      for (const [name, pdf] of Object.entries(made)) await api.writeBinary(name, new Blob([pdf as BlobPart]));
      this.close();
      await app.refreshTree();
      const n = chosen.length;
      const docs = Object.keys(changes);
      app.notify(`Converted ${n === 1 ? "one image" : `${n} images`} to PDF.${docs.length ? ` ${docs.length === 1 ? docs[0] : `${docs.length} documents`} now use${docs.length === 1 ? "s" : ""} ${n === 1 ? "it" : "them"}.` : ""}`);
      if (chosen.some((i) => i.uses.length)) await app.applyChanges(changes);
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      if (seq === this.seq) this.problem = why === "cancelled" ? "The check was stopped by another compile. Try again." : why;
    } finally {
      if (seq === this.seq) this.busy = "";
    }
  }

  close() {
    this.seq++;
    this.isOpen = this.loading = false;
    this.items = [];
    this.busy = this.problem = "";
  }
}

export const converter = new Converter();
