import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { insertionSound } from "./soundCues";

function insert(before: string, insert: string, userEvent = "input.type", after = "") {
  const state = EditorState.create({ doc: before + after });
  return insertionSound(state.update({ changes: { from: before.length, insert }, userEvent }));
}

describe("LaTeX sound cues", () => {
  it("recognizes typed citations, command snippets and accepted bibliography keys", () => {
    expect(insert("\\citep[p. 9]", "{}")).toBe("citation");
    expect(insert("", "\\textcite{}", "input.complete")).toBe("citation");
    expect(insert("\\cite{", "knuth", "input.complete")).toBe("citation");
    expect(insert("\\cite{", "k")).toBeNull();
    expect(insert("\\ref{", "figure", "input.complete")).toBeNull();
  });

  it("detects equation environments, display math and math formatting", () => {
    expect(insert("\\begin{equation", "}")).toBe("equation");
    expect(insert("\\begin{", "align*", "input.complete", "}")).toBe("equation");
    expect(insert("\\", "[")).toBe("equation");
    expect(insert("$", "$")).toBe("equation");
    expect(insert("", "$", "input.format")).toBe("equation");
    expect(insert("\\begin{equation}", "x")).toBeNull();
    expect(insert("\\end{equation", "}")).toBeNull();
  });

  it("reserves paste, redo and disk reloads for their own handling", () => {
    for (const event of ["input.paste", "redo", ""]) expect(insert("", "\\cite{}", event)).toBeNull();
  });
});
