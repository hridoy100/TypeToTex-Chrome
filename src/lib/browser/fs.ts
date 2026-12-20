// A project folder on the user's computer, through the File System Access API.
// Paths are project-relative with "/" separators, as everywhere in the UI.
import type { Entry } from "../api";

/** Folders the file tree never shows (build output, version control, caches). */
const SKIPPED_DIRS = new Set([".git", "node_modules", "_minted", ".typetotex", ".typetex"]);

function parts(rel: string): string[] {
  const out: string[] = [];
  for (const p of rel.split("/")) {
    if (p === "" || p === ".") continue;
    if (p === "..") throw `"${rel}" is outside the project`;
    out.push(p);
  }
  return out;
}

/** Chrome's own wording ("Name is not allowed") doesn't say which name; add it. */
async function named<T>(rel: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof TypeError && /not allowed/i.test(e.message)) throw `Chrome won't use "${rel}" as a file or folder name`;
    throw e;
  }
}

const isNotFound = (e: unknown) => e instanceof DOMException && (e.name === "NotFoundError" || e.name === "TypeMismatchError");

export class Workspace {
  constructor(readonly root: FileSystemDirectoryHandle) {}

  /** The folder at `rel`, made if `create` is set. */
  async dir(rel: string, create = false): Promise<FileSystemDirectoryHandle> {
    return named(rel, async () => {
      let d = this.root;
      for (const p of parts(rel)) d = await d.getDirectoryHandle(p, { create });
      return d;
    });
  }

  private async split(rel: string, create = false): Promise<[FileSystemDirectoryHandle, string]> {
    const ps = parts(rel);
    const name = ps.pop();
    if (!name) throw "That's the project folder itself";
    return named(rel, async () => {
      let d = this.root;
      for (const p of ps) d = await d.getDirectoryHandle(p, { create });
      return [d, name] as [FileSystemDirectoryHandle, string];
    });
  }

  async fileHandle(rel: string, create = false): Promise<FileSystemFileHandle> {
    const [d, name] = await this.split(rel, create);
    return named(rel, () => d.getFileHandle(name, { create }));
  }

  async file(rel: string): Promise<File> {
    try {
      return await (await this.fileHandle(rel)).getFile();
    } catch (e) {
      if (isNotFound(e)) throw `${rel} wasn't found`;
      throw e;
    }
  }

  async read(rel: string): Promise<string> {
    return (await this.file(rel)).text();
  }

  async readBytes(rel: string): Promise<Uint8Array> {
    return new Uint8Array(await (await this.file(rel)).arrayBuffer());
  }

  async write(rel: string, contents: string | Uint8Array | Blob) {
    const handle = await this.fileHandle(rel, true);
    const w = await handle.createWritable();
    try {
      await w.write(contents as FileSystemWriteChunkType);
    } finally {
      await w.close();
    }
  }

  async exists(rel: string): Promise<"file" | "dir" | null> {
    if (!parts(rel).length) return "dir";
    try {
      const [d, name] = await this.split(rel);
      for await (const [n, h] of d.entries()) if (n === name) return h.kind === "directory" ? "dir" : "file";
      return null;
    } catch (e) {
      if (isNotFound(e)) return null;
      throw e;
    }
  }

  async create(rel: string, isDir: boolean) {
    if (await this.exists(rel)) throw `${rel} already exists`;
    if (isDir) await this.dir(rel, true);
    else await this.write(rel, "");
  }

  async delete(rel: string) {
    const [d, name] = await this.split(rel);
    await d.removeEntry(name, { recursive: true });
  }

  /** Rename or move. There is no portable move for folders, so copy then delete. */
  async rename(from: string, to: string) {
    if (await this.exists(to)) throw `${to} already exists`;
    const [srcDir, srcName] = await this.split(from);
    const src = await handleIn(srcDir, srcName);
    if (!src) throw `${from} wasn't found`;
    const [dstDir, dstName] = await this.split(to, true);
    const movable = src as FileSystemHandle & { move?: (dir: FileSystemDirectoryHandle, name: string) => Promise<void> };
    if (src.kind === "file" && typeof movable.move === "function") {
      try {
        await movable.move(dstDir, dstName);
        return;
      } catch {
        // Fall back to copying below.
      }
    }
    await copyInto(src, dstDir, dstName);
    await srcDir.removeEntry(srcName, { recursive: true });
  }

  /** Copy picked or dropped files and folders into `destDir`. Returns the new paths. */
  async importHandles(sources: FileSystemHandle[], destDir: string): Promise<string[]> {
    const dest = await this.dir(destDir);
    const added: string[] = [];
    for (const src of sources) {
      if (src.kind === "directory" && (await (src as FileSystemDirectoryHandle).resolve(dest)) !== null) {
        throw "A folder can't be copied into itself";
      }
      const name = await freeName(dest, src.name);
      await copyInto(src, dest, name);
      added.push(destDir ? `${destDir}/${name}` : name);
    }
    return added;
  }

  /** The file tree: folders first, then names A–Z; hidden files and build output left out. */
  async tree(dir: FileSystemDirectoryHandle = this.root, prefix = ""): Promise<Entry[]> {
    const entries: Entry[] = [];
    for await (const [name, handle] of dir.entries()) {
      if (name.startsWith(".") && name !== ".latexmkrc") continue;
      const path = prefix ? `${prefix}/${name}` : name;
      if (handle.kind === "directory") {
        if (SKIPPED_DIRS.has(name)) continue;
        entries.push({ name, path, isDir: true, children: await this.tree(handle as FileSystemDirectoryHandle, path) });
      } else entries.push({ name, path, isDir: false });
    }
    return entries.sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  }

  /** Every file under the project (skipping build output and version control), with its handle. */
  async files(dir: FileSystemDirectoryHandle = this.root, prefix = "", out: Array<{ path: string; handle: FileSystemFileHandle }> = [], dirs: string[] = []) {
    for await (const [name, handle] of dir.entries()) {
      const path = prefix ? `${prefix}/${name}` : name;
      if (handle.kind === "directory") {
        if (SKIPPED_DIRS.has(name)) continue;
        dirs.push(path);
        await this.files(handle as FileSystemDirectoryHandle, path, out, dirs);
      } else out.push({ path, handle: handle as FileSystemFileHandle });
    }
    return { files: out, dirs };
  }
}

async function handleIn(dir: FileSystemDirectoryHandle, name: string): Promise<FileSystemHandle | null> {
  for await (const [n, h] of dir.entries()) if (n === name) return h;
  return null;
}

/** `name`, or `stem 2.ext`, `stem 3.ext`… if that is taken. */
async function freeName(dir: FileSystemDirectoryHandle, name: string): Promise<string> {
  const taken = new Set<string>();
  for await (const n of dir.keys()) taken.add(n);
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let n = 2; ; n++) if (!taken.has(`${stem} ${n}${ext}`)) return `${stem} ${n}${ext}`;
}

async function copyInto(src: FileSystemHandle, destDir: FileSystemDirectoryHandle, name: string) {
  if (src.kind === "file") {
    const file = await (src as FileSystemFileHandle).getFile();
    const w = await (await destDir.getFileHandle(name, { create: true })).createWritable();
    try {
      await w.write(file);
    } finally {
      await w.close();
    }
    return;
  }
  const sub = await destDir.getDirectoryHandle(name, { create: true });
  for await (const [n, h] of (src as FileSystemDirectoryHandle).entries()) await copyInto(h, sub, n);
}

/** Read access is not enough to edit; ask for read and write. */
export async function ensurePermission(handle: FileSystemHandle, ask: boolean): Promise<boolean> {
  const h = handle as FileSystemHandle & {
    queryPermission(o: { mode: string }): Promise<PermissionState>;
    requestPermission(o: { mode: string }): Promise<PermissionState>;
  };
  if ((await h.queryPermission({ mode: "readwrite" })) === "granted") return true;
  if (!ask) return false;
  return (await h.requestPermission({ mode: "readwrite" })) === "granted";
}
