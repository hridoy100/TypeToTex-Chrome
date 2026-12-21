// The current line's highlight, shown only while nothing is selected: on top of a
// selection it hides or blends with it (some themes paint the line opaquely).
import { Decoration, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate } from "@codemirror/view";

const line = Decoration.line({ class: "cm-activeLine" });

function decorations(view: EditorView): DecorationSet {
  const { ranges } = view.state.selection;
  if (ranges.some((r) => !r.empty)) return Decoration.none;
  const marks = [];
  let last = -1;
  for (const r of ranges) {
    const from = view.lineBlockAt(r.head).from;
    if (from > last) marks.push(line.range(from));
    last = from;
  }
  return Decoration.set(marks, true);
}

export const activeLine = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = decorations(view);
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.selectionSet || u.viewportChanged) this.decorations = decorations(u.view);
    }
  },
  { decorations: (v) => v.decorations },
);
