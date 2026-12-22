// The current line's highlight, drawn as a layer behind the text rather than as a
// background on the line itself. CodeMirror draws the selection in a layer behind
// the lines, so a line background (opaque in most themes) would paint over the
// selected text and hide it. Here the line tint sits underneath the selection,
// and both stay visible. List this extension after drawSelection(): the layer
// listed first is drawn on top.
import { layer, RectangleMarker, type EditorView, type LayerMarker } from "@codemirror/view";

function markers(view: EditorView): LayerMarker[] {
  const scroller = view.scrollDOM.getBoundingClientRect();
  const content = view.contentDOM.getBoundingClientRect();
  const baseLeft = scroller.left - view.scrollDOM.scrollLeft * view.scaleX;
  const baseTop = scroller.top - view.scrollDOM.scrollTop * view.scaleY;
  const left = (content.left - baseLeft) / view.scaleX;
  const width = content.width / view.scaleX;
  const offset = (view.documentTop - baseTop) / view.scaleY;
  const out: LayerMarker[] = [];
  let last = -1;
  for (const r of view.state.selection.ranges) {
    const block = view.lineBlockAt(r.head);
    if (block.from === last) continue;
    last = block.from;
    out.push(new RectangleMarker("cm-activeLine", left, block.top + offset, width, block.height));
  }
  return out;
}

export const activeLine = layer({
  above: false,
  class: "cm-activeLineLayer",
  markers,
  update: (u) => u.docChanged || u.selectionSet || u.viewportChanged || u.geometryChanged,
});
