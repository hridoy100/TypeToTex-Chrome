import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Diagnostic } from "../lib/api";
import { Live, SETTLED, newErrors, type Run, type Typed } from "./live";

const error = (message: string, line: number | null = 1): Diagnostic => ({ severity: "error", file: "main.tex", line, message });

/** TeX that calls every line with BAD an error, and OLD one that was always there. */
function setup(ms = 100) {
  const log: string[] = [];
  const shown: string[] = [];
  const live = new Live<string>({
    async run({ text }: Typed): Promise<Run<string>> {
      log.push(text);
      await new Promise((r) => setTimeout(r, ms));
      const problems = text.split("\n").flatMap((l, i) => (/BAD/.test(l) ? [error("Undefined", i + 1)] : /OLD/.test(l) ? [error("Old one", i + 1)] : []));
      return { result: text, hasPdf: true, problems, rerun: false };
    },
    async show(run) {
      shown.push(run.result);
    },
    report: (state, problems) => void log.push(`${state}${problems ? ` ${problems.length}` : ""}`),
  });
  const type = (text: string) => live.type({ path: "main.tex", text, line: 1 });
  return { live, log, shown, type };
}

describe("live preview", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("shows what's typed, skipping texts that were overtaken", async () => {
    const { live, shown, type } = setup();
    live.reset(new Map([["main.tex", "a"]]), []);
    for (const t of ["ab", "abc", "abcd"]) type(t);
    await vi.advanceTimersByTimeAsync(500);
    expect(shown).toEqual(["ab", "abcd"]);
  });

  it("holds back a broken line, shows the rest, and reports the error only after a rest", async () => {
    const { live, log, shown, type } = setup();
    live.reset(new Map([["main.tex", "a\nb\nc"]]), []);
    type("A\nb\nBAD");
    await vi.advanceTimersByTimeAsync(1000);
    expect(shown).toEqual(["A\nb\nc"]);
    expect(log.some((l) => l.startsWith("error"))).toBe(false);
    await vi.advanceTimersByTimeAsync(SETTLED);
    expect(log.at(-1)).toBe("error 1");
    type("A\nb\nfine");
    await vi.advanceTimersByTimeAsync(SETTLED * 2);
    expect(shown.at(-1)).toBe("A\nb\nfine");
    expect(log.at(-1)).toBe("current 0");
  });

  it("never reports an error that's finished in time", async () => {
    const { live, log, type } = setup();
    live.reset(new Map([["main.tex", "a"]]), []);
    type("BAD");
    await vi.advanceTimersByTimeAsync(1500);
    type("good");
    await vi.advanceTimersByTimeAsync(SETTLED * 3);
    expect(log.some((l) => l.startsWith("error"))).toBe(false);
  });

  it("doesn't report from an earlier pause while typing goes on", async () => {
    const { live, log, type } = setup();
    live.reset(new Map([["main.tex", "a"]]), []);
    for (let i = 0; i < 60; i++) {
      type(`BAD${"x".repeat(i)}`);
      await vi.advanceTimersByTimeAsync(70);
    }
    expect(log.some((l) => l.startsWith("error"))).toBe(false);
    await vi.advanceTimersByTimeAsync(SETTLED + 500);
    expect(log.filter((l) => l.startsWith("error"))).toHaveLength(1);
  });

  it("goes on in a document that had an error already", async () => {
    const { live, shown, type } = setup();
    live.reset(new Map([["main.tex", "a\nOLD"]]), [error("Old one", 2)]);
    type("a\nmore\nOLD");
    await vi.advanceTimersByTimeAsync(300);
    expect(shown).toEqual(["a\nmore\nOLD"]);
  });

  it("drops a run that a full compile overtook", async () => {
    const { live, shown, type } = setup();
    live.reset(new Map([["main.tex", "a"]]), []);
    type("ab");
    await vi.advanceTimersByTimeAsync(50);
    live.reset(new Map([["main.tex", "abc"]]), []);
    await vi.advanceTimersByTimeAsync(300);
    expect(shown).toEqual([]);
  });

  it("counts errors of a kind", () => {
    expect(newErrors([error("x", 3)], [error("x", 9)])).toEqual([]);
    expect(newErrors([error("x", 3)], [error("x", 3), error("x", 9)])).toHaveLength(1);
  });
});
