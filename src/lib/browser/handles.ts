// Remembering folders between visits. A FileSystemDirectoryHandle can't be
// turned into a path, but it can be kept in IndexedDB, so each opened project
// gets an id and its "root" string becomes "<id>/<folder name>".

const DB = "typetotex";
const STORE = "projects";

interface Saved { id: string; name: string; handle: FileSystemDirectoryHandle }

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise<T>((resolve, reject) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function rootFor(id: string, name: string): string {
  return `${id}/${name}`;
}

export function parseRoot(root: string): { id: string; name: string } {
  const slash = root.indexOf("/");
  return slash < 0 ? { id: root, name: root } : { id: root.slice(0, slash), name: root.slice(slash + 1) };
}

/** Keep a folder and return its root string. The same folder keeps its id. */
export async function remember(handle: FileSystemDirectoryHandle): Promise<string> {
  const all = await tx<Saved[]>("readonly", (s) => s.getAll() as IDBRequest<Saved[]>);
  for (const s of all) if (await s.handle.isSameEntry(handle)) return rootFor(s.id, s.name);
  const id = crypto.randomUUID().slice(0, 8);
  await tx("readwrite", (s) => s.put({ id, name: handle.name, handle } satisfies Saved));
  return rootFor(id, handle.name);
}

export async function recall(root: string): Promise<FileSystemDirectoryHandle | null> {
  const saved = await tx<Saved | undefined>("readonly", (s) => s.get(parseRoot(root).id) as IDBRequest<Saved | undefined>);
  return saved?.handle ?? null;
}

// Files and folders the user picked or dropped, waiting to be copied into the
// project. The UI passes these tokens around where the desktop app used paths.
const pending = new Map<string, FileSystemHandle>();
let next = 1;

export function stash(handles: FileSystemHandle[]): string[] {
  return handles.map((h) => {
    const token = `upload:${next++}`;
    pending.set(token, h);
    return token;
  });
}

export function take(tokens: string[]): FileSystemHandle[] {
  return tokens.map((t) => {
    const h = pending.get(t);
    pending.delete(t);
    if (!h) throw "That upload is no longer available; pick the files again";
    return h;
  });
}
