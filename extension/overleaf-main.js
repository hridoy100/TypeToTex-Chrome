// TypeToTeX on Overleaf, in the page's own world: moves Overleaf's editor
// (CodeMirror) to a line, reads its text and makes the changes the person chose
// in TypeToTeX's panel. The extension's other script can't reach the editor,
// which lives in the page's JavaScript.
(() => {
  /** The CodeMirror view showing the open file. */
  function editorView() {
    for (const content of document.querySelectorAll(".cm-content")) {
      const view = content.cmTile?.root?.view ?? content.cmView?.rootView?.view ?? content.cmView?.view;
      if (view?.state?.doc && typeof view.dispatch === "function") return view;
    }
    return null;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  /** The text shown before another file was asked for. */
  let left = null;
  /**
   * If another file was just asked for, wait until the editor shows it: another text than
   * before, or the one expected, and `fits` when given. False when it doesn't.
   */
  async function arrived(text, fits = () => true) {
    if (left === null) return true;
    const before = left;
    left = null;
    const now = () => editorView()?.state.doc.toString();
    const shown = () => now() !== undefined && (now() === text || now() !== before);
    for (let t = 0; t < 40 && !(shown() && fits(now())); t++) await sleep(100);
    return shown();
  }

  window.addEventListener("message", async (e) => {
    if (e.source !== window || e.data?.source !== "typetotex-goto") return;
    const line = Number(e.data.line);
    if (!(await arrived(e.data.text))) return;
    const view = editorView();
    if (!view || !Number.isInteger(line) || line < 1) return;
    const doc = view.state.doc;
    const lineText = e.data.text?.split("\n")[line - 1];
    // The text may have changed since the PDF was made: the nearest line that still says the same.
    let found = Math.min(line, doc.lines);
    if (lineText?.trim()) {
      for (let d = 0; d < doc.lines; d++) {
        const near = [line - d, line + d].find((n) => n >= 1 && n <= doc.lines && doc.line(n).text === lineText);
        if (near) {
          found = near;
          break;
        }
      }
    }
    const at = doc.line(found);
    const scroll = view.constructor?.scrollIntoView?.(at.from, { y: "center" });
    view.dispatch({ selection: { anchor: at.from, head: at.to }, ...(scroll ? { effects: scroll } : { scrollIntoView: true }) });
    view.focus();
  });

  // ---- Live preview: telling what's typed ----------------------------------

  let watching = 0;
  let told = null;
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "typetotex-watch") return;
    clearInterval(watching);
    watching = 0;
    told = null;
    if (!e.data.on) return;
    // The editor keeps each version of its text as one object, so this costs nothing between changes.
    watching = setInterval(() => {
      const state = editorView()?.state;
      if (!state || state.doc === told) return;
      told = state.doc;
      window.postMessage({ source: "typetotex-typed", text: told.toString(), line: told.lineAt(state.selection.main.head).number }, location.origin);
    }, 80);
  });

  // ---- Reading and changing the text ---------------------------------------

  const answer = (id, data) => window.postMessage({ source: "typetotex-editor", id, ...data }, location.origin);
  const MOVED = "The text has changed since it was read, so nothing was changed. Try again.";

  /** Where a passage is now: where it was, or the only place that has it. -1 when that's not sure. */
  function find(text, { at, before }) {
    if (text.startsWith(before, at)) return at;
    if (!before.trim()) return -1;
    const first = text.indexOf(before);
    return first >= 0 && text.indexOf(before, first + 1) < 0 ? first : -1;
  }

  /** Make every change at once, so one Undo takes them back, or none. Returns what went wrong, or "". */
  function apply(view, changes) {
    if (view.state.readOnly || !view.contentDOM.isContentEditable) return "You can't edit this project here, so nothing was changed.";
    const text = view.state.doc.toString();
    const all = [];
    for (const change of changes) {
      const start = find(text, change);
      if (start < 0) return MOVED;
      for (const e of change.edits) all.push({ from: start + e.from, to: start + e.to, insert: e.insert });
    }
    if (!all.length) return "";
    all.sort((a, b) => a.from - b.from);
    if (all.some((e, i) => i && e.from < all[i - 1].to)) return MOVED;
    const scroll = view.constructor?.scrollIntoView?.(all[0].from, { y: "center" });
    view.dispatch({ changes: all, userEvent: "input.complete", ...(scroll ? { effects: scroll } : {}) });
    view.focus();
    return "";
  }

  window.addEventListener("message", async (e) => {
    if (e.source !== window || e.data?.source !== "typetotex-edit") return;
    const { id, type, changes, text } = e.data;
    const view = editorView();
    if (type === "leaving") {
      left = view ? view.state.doc.toString() : "";
      return answer(id, {});
    }
    if (type === "read") {
      if (!view) return answer(id, { problem: "Open a .tex file in Overleaf's editor first." });
      const { from, to } = view.state.selection.main;
      const line = view.state.doc.lineAt(view.state.selection.main.head).number;
      return answer(id, { text: view.state.doc.toString(), from, to, line });
    }
    if (type === "apply") {
      if (!(await arrived(text, (now) => changes.every((c) => find(now, c) >= 0)))) return answer(id, { problem: "Overleaf didn't open the file, so nothing was changed in it." });
      const view = editorView();
      if (!view) return answer(id, { problem: "Open a .tex file in Overleaf's editor first." });
      answer(id, { problem: apply(view, changes) });
    }
  });
})();
