import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Compiler, ENDLESS } from "./compiler";
import type { Workspace } from "./fs";

/** A worker that answers every run at once, except documents that say LOOP. */
class FakeWorker {
  static made = 0;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  private stuck = false;
  constructor() {
    FakeWorker.made++;
  }
  postMessage(msg: { type: string; id: number; job: { files: Array<{ contents: unknown }> } }) {
    if (this.stuck) return;
    if (msg.type === "init") return void queueMicrotask(() => this.onmessage?.({ data: { type: "ready" } }));
    if (msg.job.files.some((f) => String(f.contents).includes("LOOP"))) return void (this.stuck = true);
    queueMicrotask(() => this.onmessage?.({ data: { type: "result", id: msg.id, result: { pdf: null, log: "", carry: [], projectDir: "/p", exitCode: 0 } } }));
  }
  terminate() {
    this.onmessage = null;
  }
}
const ws = {
  read: async () => "x",
  files: async () => ({ files: [], dirs: [] }),
  exists: async () => false,
} as unknown as Workspace;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("Worker", FakeWorker);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("ends a trial run that never finishes, and goes on working", async () => {
  const c = new Compiler();
  expect(await c.check(ws, "r", "main.tex", null, { "main.tex": "fine" })).toEqual([]);
  const made = FakeWorker.made;
  const looping = c.check(ws, "r", "main.tex", null, { "main.tex": "LOOP" });
  await vi.advanceTimersByTimeAsync(61_000);
  expect((await looping).map((d) => [d.severity, d.message])).toEqual([["error", ENDLESS]]);
  expect(await c.check(ws, "r", "main.tex", null, { "main.tex": "fine" })).toEqual([]);
  expect(FakeWorker.made).toBe(made + 1);
  const page = c.typeset(ws, "r", "main.tex", null, "LOOP").catch((e) => e);
  await vi.advanceTimersByTimeAsync(61_000);
  expect(await page).toBe(ENDLESS);
});
