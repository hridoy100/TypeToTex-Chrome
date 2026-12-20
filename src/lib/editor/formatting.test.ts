import { describe, expect, it } from "vitest";
import { EditorSelection, EditorState } from "@codemirror/state";
import { toggleWrap } from "./formatting";

function run(doc: string, from: number, to: number) {
  const state = EditorState.create({ doc, selection: EditorSelection.single(from, to) });
  const next = state.update(toggleWrap(state, "\\textbf{", "}")).state;
  const sel = next.selection.main;
  return { doc: next.doc.toString(), sel: next.sliceDoc(sel.from, sel.to), cursor: sel.from };
}

describe("toggleWrap", () => {
  it("wraps a selection and keeps it selected", () => {
    expect(run("make this bold", 5, 9)).toEqual({ doc: "make \\textbf{this} bold", sel: "this", cursor: 13 });
  });

  it("unwraps when the selection is already wrapped", () => {
    expect(run("make \\textbf{this} bold", 13, 17)).toMatchObject({ doc: "make this bold", sel: "this" });
  });

  it("inserts an empty pair at a bare cursor", () => {
    expect(run("ab", 1, 1)).toEqual({ doc: "a\\textbf{}b", sel: "", cursor: 9 });
  });
});
