import { describe, expect, it } from "vitest";
import { deflateRawSync } from "node:zlib";
import { unzip } from "./zip";

/** A minimal .zip writer, for building test archives. */
function zip(files: Array<{ path: string; text: string; deflate?: boolean }>): ArrayBuffer {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.path);
    const raw = enc.encode(f.text);
    const body = f.deflate ? new Uint8Array(deflateRawSync(raw)) : raw;
    const local = new Uint8Array(30 + name.length + body.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, f.deflate ? 8 : 0, true);
    lv.setUint32(18, body.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(body, 30 + name.length);
    const dir = new Uint8Array(46 + name.length);
    const dv = new DataView(dir.buffer);
    dv.setUint32(0, 0x02014b50, true);
    dv.setUint16(10, f.deflate ? 8 : 0, true);
    dv.setUint32(20, body.length, true);
    dv.setUint32(24, raw.length, true);
    dv.setUint16(28, name.length, true);
    dv.setUint32(42, offset, true);
    dir.set(name, 46);
    locals.push(local);
    central.push(dir);
    offset += local.length;
  }
  const dirSize = central.reduce((n, d) => n + d.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, dirSize, true);
  ev.setUint32(16, offset, true);
  const all = new Uint8Array(offset + dirSize + 22);
  let at = 0;
  for (const part of [...locals, ...central, end]) {
    all.set(part, at);
    at += part.length;
  }
  return all.buffer;
}

describe("unzip", () => {
  it("reads stored and deflated files, in folders", async () => {
    const text = "\\documentclass{article}\n".repeat(50);
    const entries = await unzip(zip([
      { path: "main.tex", text, deflate: true },
      { path: "chapters/intro.tex", text: "Hello", deflate: false },
    ]));
    const dec = new TextDecoder();
    expect(entries.map((e) => [e.path, dec.decode(e.bytes)])).toEqual([
      ["main.tex", text],
      ["chapters/intro.tex", "Hello"],
    ]);
  });

  it("rejects something that isn't a zip", async () => {
    await expect(unzip(new TextEncoder().encode("<html>Sign in</html>").buffer as ArrayBuffer)).rejects.toThrow("valid .zip");
  });
});
