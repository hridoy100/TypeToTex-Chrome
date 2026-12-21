// Zoom for the Overleaf panel's PDF, as Overleaf offers it: fit to width, fit
// to page, or a percentage (100% shows a page at its printed size).

export type Zoom = "width" | "page" | number;

/** CSS pixels per PDF point at 100%. */
export const PX_PER_PT = 96 / 72;
export const STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
export const MIN = STEPS[0];
export const MAX = STEPS[STEPS.length - 1];

const clamp = (z: number) => Math.min(MAX, Math.max(MIN, z));

/** CSS pixels per PDF point for a zoom, given the page sizes (points) and the room to show them. */
export function scaleFor(zoom: Zoom, pages: Array<{ width: number; height: number }>, roomWidth: number, roomHeight: number): number {
  if (typeof zoom === "number") return clamp(zoom) * PX_PER_PT;
  if (!pages.length) return PX_PER_PT;
  // Fit the widest page, as Overleaf does, so no page is cut off.
  const widest = Math.max(...pages.map((p) => p.width));
  const byWidth = Math.max(roomWidth, 50) / widest;
  if (zoom === "width") return byWidth;
  const tallest = Math.max(...pages.map((p) => p.height));
  return Math.min(byWidth, Math.max(roomHeight, 50) / tallest);
}

/** The next preset zoom in (+1) or out (-1) from a scale. */
export function step(scale: number, direction: 1 | -1): number {
  const z = scale / PX_PER_PT;
  if (direction > 0) return STEPS.find((s) => s > z * 1.01) ?? MAX;
  return [...STEPS].reverse().find((s) => s < z * 0.99) ?? MIN;
}

/** A zoom multiplied by a factor (a pinch or Ctrl+wheel), kept within range. */
export function scaled(scale: number, factor: number): number {
  return clamp((scale / PX_PER_PT) * factor);
}

/** "125%" for a scale. */
export const percent = (scale: number) => `${Math.round((scale / PX_PER_PT) * 100)}%`;
