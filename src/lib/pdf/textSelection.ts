// Smooth text selection over pdf.js text layers, after pdf.js's own viewer
// (TextLayerBuilder). Text spans are absolutely placed, so a drag that starts
// or passes over a gap between them would make the browser select from the
// layer's start or end. An "endOfContent" block is moved right after the end of
// the selection and stretched over the page, which keeps the selection where
// the pointer is.

const layers = new Map<HTMLElement, HTMLElement>(); // text layer -> its endOfContent
let listening = false;
let prevRange: Range | null = null;

function reset(end: HTMLElement, layer: HTMLElement) {
  layer.append(end);
  end.style.width = "";
  end.style.height = "";
  end.style.userSelect = "";
  layer.classList.remove("selecting");
}

function onSelectionChange() {
  const selection = document.getSelection();
  if (!selection || selection.rangeCount === 0) {
    for (const [layer, end] of layers) reset(end, layer);
    return;
  }
  const active = new Set<HTMLElement>();
  for (let i = 0; i < selection.rangeCount; i++) {
    const range = selection.getRangeAt(i);
    for (const layer of layers.keys()) if (!active.has(layer) && range.intersectsNode(layer)) active.add(layer);
  }
  for (const [layer, end] of layers) {
    if (active.has(layer)) layer.classList.add("selecting");
    else reset(end, layer);
  }

  const range = selection.getRangeAt(0);
  const modifyStart =
    prevRange !== null &&
    (range.compareBoundaryPoints(Range.END_TO_END, prevRange) === 0 || range.compareBoundaryPoints(Range.START_TO_END, prevRange) === 0);
  let anchor: Node = modifyStart ? range.startContainer : range.endContainer;
  if (anchor.nodeType === Node.TEXT_NODE) anchor = anchor.parentNode!;
  if (!modifyStart && range.endOffset === 0) {
    // The selection ends at the very start of a node: put the block after the previous one with text.
    do {
      while (anchor && !anchor.previousSibling) anchor = anchor.parentNode!;
      if (!anchor) break;
      anchor = anchor.previousSibling!;
    } while (anchor && !anchor.childNodes.length);
  }
  const layer = anchor?.parentElement?.closest<HTMLElement>(".textLayer");
  const end = layer && layers.get(layer);
  if (layer && end && anchor.parentElement) {
    end.style.width = layer.style.width;
    end.style.height = layer.style.height;
    end.style.userSelect = "text";
    anchor.parentElement.insertBefore(end, modifyStart ? anchor : anchor.nextSibling);
  }
  prevRange = range.cloneRange();
}

function onPointerUp() {
  for (const [layer, end] of layers) reset(end, layer);
}

type Caret = { node: Text; offset: number };

/** Squared distance from a point to a rectangle (0 inside it), weighting vertical distance more, to stay on the line. */
function distance(r: DOMRect, x: number, y: number): number {
  const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
  const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
  return dx * dx + 16 * dy * dy;
}

/** The text position nearest a point in a text layer: in the span under it, or at the edge of the closest span. */
function caretAt(layer: HTMLElement, x: number, y: number): Caret | null {
  const hit = document.caretRangeFromPoint?.(x, y);
  if (hit && hit.startContainer.nodeType === Node.TEXT_NODE && layer.contains(hit.startContainer)) {
    return { node: hit.startContainer as Text, offset: hit.startOffset };
  }
  let best: HTMLElement | null = null;
  let bestD = Infinity;
  for (const span of layer.querySelectorAll<HTMLElement>("span")) {
    if (span.firstChild?.nodeType !== Node.TEXT_NODE || !span.textContent) continue;
    const d = distance(span.getBoundingClientRect(), x, y);
    if (d < bestD) { bestD = d; best = span; }
  }
  if (!best) return null;
  const node = best.firstChild as Text;
  const r = best.getBoundingClientRect();
  return { node, offset: x <= r.left + r.width / 2 ? 0 : node.length };
}

/**
 * Chrome won't begin a drag selection from a press between the spans (on the
 * layer itself), so do that drag by hand, from the text nearest the press.
 */
function startFromGap(layer: HTMLElement, e: MouseEvent) {
  if (e.button !== 0 || e.target !== layer || e.detail > 1 || e.shiftKey) return;
  const anchor = caretAt(layer, e.clientX, e.clientY);
  if (!anchor) return;
  e.preventDefault();
  const selection = document.getSelection();
  if (!selection) return;
  selection.collapse(anchor.node, anchor.offset);
  const move = (m: MouseEvent) => {
    const under = (document.elementFromPoint(m.clientX, m.clientY) as HTMLElement | null)?.closest<HTMLElement>(".textLayer");
    const focus = caretAt(under && layers.has(under) ? under : layer, m.clientX, m.clientY);
    if (focus) selection.setBaseAndExtent(anchor.node, anchor.offset, focus.node, focus.offset);
  };
  const up = () => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up);
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up);
}

/** Make a rendered text layer selectable smoothly. Returns a function that undoes it. */
export function trackTextLayer(layer: HTMLElement): () => void {
  const end = document.createElement("div");
  end.className = "endOfContent";
  layer.append(end);
  layer.addEventListener("mousedown", (e) => {
    startFromGap(layer, e);
    layer.classList.add("selecting");
  });
  layers.set(layer, end);
  if (!listening) {
    listening = true;
    document.addEventListener("selectionchange", onSelectionChange);
    document.addEventListener("pointerup", onPointerUp);
    window.addEventListener("blur", onPointerUp);
  }
  return () => {
    layers.delete(layer);
    if (layers.size === 0 && listening) {
      listening = false;
      prevRange = null;
      document.removeEventListener("selectionchange", onSelectionChange);
      document.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("blur", onPointerUp);
    }
  };
}
