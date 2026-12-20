// Reads a .zip archive (as Overleaf's "Download as source" gives it) with no
// library: the central directory lists every file, and each one is stored or
// deflated, which the browser's DecompressionStream undoes.

export interface ZipEntry {
  path: string;
  bytes: Uint8Array;
}

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_HEADER = 0x04034b50;

export async function unzip(data: ArrayBuffer): Promise<ZipEntry[]> {
  const view = new DataView(data);
  const end = findEndOfDirectory(view);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const decoder = new TextDecoder();
  const out: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== DIRECTORY_ENTRY) throw new Error("This isn't a valid .zip file.");
    const method = view.getUint16(at + 10, true);
    const compressedSize = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const localAt = view.getUint32(at + 42, true);
    const path = decoder.decode(new Uint8Array(data, at + 46, nameLength));
    at += 46 + nameLength + extraLength + commentLength;
    if (path.endsWith("/")) continue; // a folder
    if (view.getUint32(localAt, true) !== LOCAL_HEADER) throw new Error(`The .zip entry for ${path} is damaged.`);
    const start = localAt + 30 + view.getUint16(localAt + 26, true) + view.getUint16(localAt + 28, true);
    const raw = new Uint8Array(data, start, compressedSize);
    if (method === 0) out.push({ path, bytes: raw.slice() });
    else if (method === 8) out.push({ path, bytes: await inflate(raw) });
    else throw new Error(`${path} uses a .zip compression method this reader doesn't know (${method}).`);
  }
  return out;
}

function findEndOfDirectory(view: DataView): number {
  // The record is 22 bytes, followed by a comment of up to 65535 bytes.
  const last = view.byteLength - 22;
  for (let at = last; at >= Math.max(0, last - 65535); at--) {
    if (view.getUint32(at, true) === END_OF_DIRECTORY) return at;
  }
  throw new Error("This isn't a valid .zip file.");
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
