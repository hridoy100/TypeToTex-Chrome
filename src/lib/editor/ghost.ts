// Ghost text: a suggestion shown in grey after the cursor. Tab accepts it,
// Ctrl/Cmd+→ accepts its next word, Esc dismisses it, and typing what it says keeps
// the rest. Alt+\ asks for one straight away.
import { Prec, StateEffect, StateField, Transaction, type EditorState, type Extension } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, keymap, type ViewUpdate } from "@codemirror/view";
import { completionStatus } from "@codemirror/autocomplete";
import { findTrigger } from "./completion";

export interface Ghost {
  pos: number;
  text: string;
}

export interface GhostContext {
  prefix: string;
  suffix: string;
}

const setGhost = StateEffect.define<Ghost | null>();

class GhostWidget extends WidgetType {
  constructor(readonly text: string) {
    super();
  }
  eq(other: GhostWidget) {
    return other.text === this.text;
  }
  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-ghost";
    span.textContent = this.text;
    span.setAttribute("aria-hidden", "true");
    return span;
  }
  ignoreEvent() {
    return false;
  }
}

export const ghostField = StateField.define<Ghost | null>({
  create: () => null,
  update(ghost, tr) {
    for (const e of tr.effects) if (e.is(setGhost)) return e.value;
    if (!ghost) return ghost;
    if (tr.docChanged) {
      // Typing the suggestion's next characters keeps the rest of it.
      const typed: string[] = [];
      let simple = true;
      tr.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
        if (typed.length || fromA !== ghost.pos || toA !== fromA) simple = false;
        else typed.push(inserted.toString());
      });
      const t = typed[0] ?? "";
      if (simple && t && ghost.text.startsWith(t) && t.length < ghost.text.length) return { pos: ghost.pos + t.length, text: ghost.text.slice(t.length) };
      return null;
    }
    const sel = tr.state.selection.main;
    if (tr.selection && (!sel.empty || sel.head !== ghost.pos)) return null;
    return ghost;
  },
  provide: (f) =>
    EditorView.decorations.from(f, (g) => (g ? Decoration.set([Decoration.widget({ widget: new GhostWidget(g.text), side: 1 }).range(g.pos)]) : Decoration.none)),
});

/** What to send for a suggestion at `pos`, or null where one doesn't make sense. */
export function ghostContext(state: EditorState, pos: number, explicit = false): GhostContext | null {
  const line = state.doc.lineAt(pos);
  const before = line.text.slice(0, pos - line.from);
  const after = line.text.slice(pos - line.from);
  // Only at the end of a line (closing brackets may follow).
  if (!/^[\s})\]$]*$/.test(after)) return null;
  // Not in a comment, and not where the list of commands, labels or files does the job.
  if (/(^|[^\\])%/.test(before)) return null;
  if (findTrigger(before)) return null;
  if (!explicit) {
    // Wait for a few words, ended by a space.
    if (!/\S\s$/.test(before) || before.trim().split(/\s+/).length < 3) return null;
  }
  const text = state.doc.toString();
  return { prefix: text.slice(Math.max(0, pos - 3000), pos), suffix: text.slice(pos, pos + 800) };
}

function accept(view: EditorView, part?: "word"): boolean {
  const ghost = view.state.field(ghostField, false);
  if (!ghost) return false;
  const text = part === "word" ? (/^\s*\S+/.exec(ghost.text)?.[0] ?? ghost.text) : ghost.text;
  const end = ghost.pos + text.length;
  view.dispatch({
    changes: { from: ghost.pos, insert: text },
    selection: { anchor: end },
    effects: setGhost.of(text.length < ghost.text.length ? { pos: end, text: ghost.text.slice(text.length) } : null),
    userEvent: "input.complete",
  });
  return true;
}

export interface GhostOptions {
  suggest: (ctx: GhostContext, signal: AbortSignal) => Promise<string | null>;
  enabled: () => boolean;
  /** Quiet time after typing before asking, in milliseconds. */
  delay?: number;
}

export function ghostText(options: GhostOptions): Extension {
  const delay = options.delay ?? 700;
  const plugin = ViewPlugin.fromClass(
    class {
      timer: ReturnType<typeof setTimeout> | undefined;
      abort: AbortController | null = null;
      constructor(readonly view: EditorView) {}
      update(u: ViewUpdate) {
        if (!u.docChanged && !u.selectionSet) return;
        this.cancel();
        const typed = u.transactions.some((t) => {
          const event = t.annotation(Transaction.userEvent);
          return event === "input.type" || event === "input";
        });
        if (typed && !u.state.field(ghostField, false)) this.timer = setTimeout(() => this.request(), delay);
      }
      cancel() {
        clearTimeout(this.timer);
        this.abort?.abort();
        this.abort = null;
      }
      async request(explicit = false) {
        const { state } = this.view;
        const sel = state.selection.main;
        if (!options.enabled() || !sel.empty) return;
        if (!explicit && completionStatus(state) === "active") return;
        const ctx = ghostContext(state, sel.head, explicit);
        if (!ctx) return;
        const abort = new AbortController();
        this.abort = abort;
        try {
          const text = await options.suggest(ctx, abort.signal);
          const now = this.view.state;
          if (!text || abort.signal.aborted || now.doc !== state.doc || now.selection.main.head !== sel.head) return;
          if (completionStatus(now) === "active") return;
          this.view.dispatch({ effects: setGhost.of({ pos: sel.head, text }) });
        } catch {
          // A stopped or failed request just shows nothing.
        } finally {
          if (this.abort === abort) this.abort = null;
        }
      }
      destroy() {
        this.cancel();
      }
    },
  );
  return [
    ghostField,
    plugin,
    Prec.highest(
      keymap.of([
        { key: "Tab", run: (view) => completionStatus(view.state) !== "active" && accept(view) },
        { key: "Mod-ArrowRight", run: (view) => accept(view, "word") },
        {
          key: "Escape",
          run: (view) => {
            if (!view.state.field(ghostField, false)) return false;
            view.dispatch({ effects: setGhost.of(null) });
            return true;
          },
        },
        {
          key: "Alt-\\",
          run: (view) => {
            if (!options.enabled()) return false;
            void view.plugin(plugin)?.request(true);
            return true;
          },
        },
      ]),
    ),
    EditorView.baseTheme({ ".cm-ghost": { opacity: "0.45", fontStyle: "italic", pointerEvents: "none" } }),
  ];
}
