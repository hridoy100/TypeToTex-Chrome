// A small "Improve table" button after each \begin{tabular}.
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { uncommented } from "../browser/structure";

class TableButton extends WidgetType {
  constructor(private readonly onOpen: (line: number) => void) {
    super();
  }
  eq() {
    return true;
  }
  toDOM(view: EditorView) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "cm-table-button";
    button.textContent = "Improve table";
    button.title = "Clean up, fit or reorganize this table, with a preview";
    // Keep the click from moving the cursor.
    button.addEventListener("mousedown", (e) => e.preventDefault());
    button.addEventListener("click", () => this.onOpen(view.state.doc.lineAt(view.posAtDOM(button)).number));
    return button;
  }
  ignoreEvent() {
    return true;
  }
}

const TABLE = /\\begin\s*\{tabular[*x]?\}/;

export function tableButtons(onOpen: (line: number) => void) {
  const widget = Decoration.widget({ widget: new TableButton(onOpen), side: 1 });
  const find = (view: EditorView): DecorationSet => {
    const marks = [];
    let last = -1;
    for (const { from, to } of view.visibleRanges) {
      for (let at = from; at <= to; ) {
        const line = view.state.doc.lineAt(at);
        if (line.from > last && TABLE.test(uncommented(line.text))) marks.push(widget.range(line.to));
        last = line.from;
        at = line.to + 1;
      }
    }
    return Decoration.set(marks);
  };
  return [
    ViewPlugin.fromClass(
      class {
        decorations: DecorationSet;
        constructor(view: EditorView) {
          this.decorations = find(view);
        }
        update(u: ViewUpdate) {
          if (u.docChanged || u.viewportChanged) this.decorations = find(u.view);
        }
      },
      { decorations: (v) => v.decorations },
    ),
    EditorView.theme({
      ".cm-table-button": {
        marginLeft: "12px", padding: "0 7px", border: "1px solid var(--rule)", borderRadius: "6px", background: "var(--paper-raised)",
        color: "var(--accent)", font: "11px/17px var(--font-ui)", cursor: "pointer", verticalAlign: "1px", whiteSpace: "nowrap",
      },
      ".cm-table-button:hover, .cm-table-button:focus-visible": { background: "var(--accent-soft)" },
    }),
  ];
}
