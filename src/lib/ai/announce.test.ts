import { describe, expect, it } from "vitest";
import type { Diagnostic } from "../api";
import type { FixState } from "./assistant.svelte";
import { announcement, verdictText } from "./announce";

const state = (patch: Partial<FixState>): FixState => ({
  phase: "starting", progress: null, progressText: "", modelName: "Model", downloadSize: "", proposal: null, verdict: null,
  message: "", attempt: 0, note: "", describing: false, other: null, ...patch,
});
const proposal = { file: "main.tex", start: 3, end: 3, original: ["a"], replacement: ["b"], usePackage: null, explanation: "Adds the missing brace.", source: "model" as const };
const error = { severity: "error", message: "Missing $ inserted.", file: "main.tex", line: 7 } as Diagnostic;

describe("what a screen reader hears", () => {
  it("says the fix and what TeX made of it", () => {
    expect(announcement(state({ phase: "done", proposal, verdict: { kind: "fixed" } as never }), false, "AI Fix")).toBe("Fix ready. Adds the missing brace. Checked: with this change the error is gone.");
    expect(announcement(state({ phase: "done", proposal, verdict: { kind: "partial", errors: [error] } as never }), false, "AI Fix")).toContain("TeX then reports: Missing $ inserted.");
  });
  it("reads a description out, with a warning about how it was made", () => {
    const said = announcement(state({ phase: "done", proposal: { ...proposal, explanation: "A line chart of two methods.", source: "description" }, verdict: { kind: "fixed" } as never, note: "Written without seeing it." }), true, "AI Fix");
    expect(said).toMatch(/^Description ready\. A line chart of two methods\. .*Written without seeing it\.$/);
  });
  it("says why there is none, and what has to be agreed to", () => {
    expect(announcement(state({ phase: "failed", message: "Try again." }), false, "Quick Fix")).toBe("No fix: Try again.");
    expect(announcement(state({ phase: "failed", message: "Try again." }), true, "AI Fix")).toBe("No description: Try again.");
    expect(announcement(state({ phase: "needs-download", downloadSize: "about 3.0 GB" }), true, "AI Fix")).toContain("Model, about 3.0 GB");
  });
  it("stays quiet about steps in between", () => {
    for (const phase of ["thinking", "checking"] as const) expect(announcement(state({ phase }), false, "AI Fix")).toBeNull();
  });
  it("names the place TeX trips over a description", () => {
    expect(verdictText({ kind: "failed", errors: [error] } as never, true)).toContain('"Missing $ inserted." at line 7');
  });
});
