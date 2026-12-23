// "Resize" and "Move to file": after the \begin of the figure, table or drawing the cursor
// is in, and above a selection of several lines. "Improve writing": above selected text.
import { StateEffect, StateField, type EditorState } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, showTooltip, type DecorationSet, type Tooltip, type ViewUpdate } from "@codemirror/view";
import { offeredBlock } from "../blocks/blocks";

export interface BlockActions {
  resize: () => void;
  move: () => void;
  /** The next two need a model: offered only while this says so. */
  ai: () => boolean;
  write: () => void;
  ask: () => void;
}

function buttons(actions: BlockActions, which = { block: true, text: false }): HTMLElement {
  const box = document.createElement("span");
  box.className = "cm-block-buttons";
  for (const [text, title, run] of [
    ...(which.text ? [["Improve writing", "Fix grammar, make it clearer or shorten it", actions.write] as const, ["Ask AI", "Ask about it in the chat", actions.ask] as const] : []),
    ...(which.block ? ([
    ["Resize", "Set how wide it is", actions.resize],
    ["Move to file", "Put it in its own .tex file and \\input it here", actions.move],
    ] as const) : []),
  ]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.title = title;
    // Keep the click from moving the cursor.
    button.addEventListener("mousedown", (e) => e.preventDefault());
    button.addEventListener("click", run);
    box.append(button);
  }
  return box;
}

class Buttons extends WidgetType {
  constructor(private readonly actions: BlockActions) {
    super();
  }
  eq() {
    return true;
  }
  toDOM() {
    return buttons(this.actions);
  }
  ignoreEvent() {
    return true;
  }
}

export function blockButtons(actions: BlockActions) {
  const widget = Decoration.widget({ widget: new Buttons(actions), side: 2 });
  const find = (state: EditorState): DecorationSet => {
    const { main } = state.selection;
    const block = main.empty ? offeredBlock(state.doc.toString(), main.head) : null;
    return block ? Decoration.set([widget.range(state.doc.lineAt(block.from).to)]) : Decoration.none;
  };

  // The tooltip waits until the selection rests, so it isn't in the way while dragging.
  const show = StateEffect.define<Tooltip>();
  const tooltip = StateField.define<Tooltip | null>({
    create: () => null,
    update(value, tr) {
      if (tr.selection || tr.docChanged) value = null;
      for (const e of tr.effects) if (e.is(show)) value = e.value;
      return value;
    },
    provide: (f) => showTooltip.from(f),
  });
  const several = (state: EditorState) => {
    const { from, to } = state.selection.main;
    return state.selection.ranges.length === 1 && state.doc.lineAt(from).number < state.doc.lineAt(to).number;
  };

  /** Selected words that read as text, not a command or a formula. */
  const reads = (state: EditorState) => {
    const { from, to } = state.selection.main;
    return state.selection.ranges.length === 1 && to - from < 20000 && (state.sliceDoc(from, to).replace(/\\[A-Za-z]+|\$[^$]*\$/g, " ").match(/\p{L}{2,}/gu)?.length ?? 0) >= 3;
  };

  return [
    tooltip,
    ViewPlugin.fromClass(
      class {
        decorations: DecorationSet;
        timer: ReturnType<typeof setTimeout> | undefined;
        constructor(view: EditorView) {
          this.decorations = find(view.state);
        }
        update(u: ViewUpdate) {
          if (!u.docChanged && !u.selectionSet) return;
          this.decorations = find(u.state);
          clearTimeout(this.timer);
          if (several(u.state) || (actions.ai() && reads(u.state))) {
            this.timer = setTimeout(() => {
              const which = { block: several(u.view.state), text: actions.ai() && reads(u.view.state) };
              if (!which.block && !which.text) return;
              const pos = u.view.state.selection.main.from;
              u.view.dispatch({ effects: show.of({ pos, above: true, create: () => ({ dom: buttons(actions, which) }) }) });
            }, 300);
          }
        }
        destroy() {
          clearTimeout(this.timer);
        }
      },
      { decorations: (v) => v.decorations },
    ),
    EditorView.theme({
      ".cm-block-buttons": { whiteSpace: "nowrap" },
      ".cm-block-buttons button": {
        padding: "0 7px", border: "1px solid var(--rule)", borderRadius: "6px", background: "var(--paper-raised)",
        color: "var(--accent)", font: "11px/17px var(--font-ui)", cursor: "pointer", verticalAlign: "1px",
      },
      ".cm-line .cm-block-buttons button": { marginLeft: "8px" },
      ".cm-block-buttons button:hover, .cm-block-buttons button:focus-visible": { background: "var(--accent-soft)" },
      ".cm-tooltip.cm-block-buttons": {
        display: "flex", gap: "4px", padding: "4px", border: "1px solid var(--rule)", borderRadius: "8px",
        background: "var(--paper-raised)", boxShadow: "0 4px 14px rgb(0 0 0 / 0.15)",
      },
    }),
  ];
}
