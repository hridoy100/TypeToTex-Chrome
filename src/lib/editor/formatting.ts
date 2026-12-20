// Formatting commands: wrap the selection in a LaTeX command, or unwrap it if
// it is already wrapped. With no selection, insert the pair and place the cursor inside.
import { EditorSelection, type EditorState, type TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";

export function toggleWrap(state: EditorState, before: string, after: string): TransactionSpec {
  return state.changeByRange((range) => {
    const doc = state.doc;
    const outerFrom = range.from - before.length;
    const outerTo = range.to + after.length;
    const alreadyWrapped =
      outerFrom >= 0 &&
      outerTo <= doc.length &&
      doc.sliceString(outerFrom, range.from) === before &&
      doc.sliceString(range.to, outerTo) === after;

    if (alreadyWrapped) {
      return {
        changes: [
          { from: outerFrom, to: range.from, insert: "" },
          { from: range.to, to: outerTo, insert: "" },
        ],
        range: EditorSelection.range(outerFrom, range.to - before.length),
      };
    }
    return {
      changes: [
        { from: range.from, insert: before },
        { from: range.to, insert: after },
      ],
      range: EditorSelection.range(range.from + before.length, range.to + before.length),
    };
  });
}

export const wrapSelection = (before: string, after: string) => (view: EditorView) => {
  view.dispatch(view.state.update(toggleWrap(view.state, before, after), { scrollIntoView: true, userEvent: "input.format" }));
  return true;
};
