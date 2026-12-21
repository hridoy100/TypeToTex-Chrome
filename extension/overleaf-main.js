// TypeToTeX on Overleaf, in the page's own world: moves Overleaf's editor
// (CodeMirror) to a line when TypeToTeX's panel asks for it. The extension's
// other script can't reach the editor, which lives in the page's JavaScript.
(() => {
  /** The CodeMirror view showing the open file. */
  function editorView() {
    for (const content of document.querySelectorAll(".cm-content")) {
      const view = content.cmTile?.root?.view ?? content.cmView?.rootView?.view ?? content.cmView?.view;
      if (view?.state?.doc && typeof view.dispatch === "function") return view;
    }
    return null;
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "typetotex-goto") return;
    const line = Number(e.data.line);
    const view = editorView();
    if (!view || !Number.isInteger(line) || line < 1) return;
    const at = view.state.doc.line(Math.min(line, view.state.doc.lines));
    const scroll = view.constructor?.scrollIntoView?.(at.from, { y: "center" });
    view.dispatch({ selection: { anchor: at.from, head: at.to }, ...(scroll ? { effects: scroll } : { scrollIntoView: true }) });
    view.focus();
  });
})();
