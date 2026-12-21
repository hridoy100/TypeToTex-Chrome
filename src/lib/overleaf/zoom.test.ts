import { describe, expect, it } from "vitest";
import { PX_PER_PT, percent, scaleFor, scaled, step } from "./zoom";

const letter = { width: 612, height: 792 };

describe("scaleFor", () => {
  it("fits the widest page to the width", () => {
    expect(scaleFor("width", [letter, { width: 792, height: 612 }], 792, 500)).toBe(1);
  });
  it("fits a whole page", () => {
    expect(scaleFor("page", [letter], 1224, 396)).toBe(0.5);
    expect(scaleFor("page", [letter], 306, 2000)).toBe(0.5);
  });
  it("shows 100% at printed size, within limits", () => {
    expect(scaleFor(1, [letter], 100, 100)).toBe(PX_PER_PT);
    expect(scaleFor(10, [letter], 100, 100)).toBe(4 * PX_PER_PT);
  });
});

describe("step", () => {
  it("moves between presets", () => {
    expect(step(PX_PER_PT, 1)).toBe(1.1);
    expect(step(PX_PER_PT, -1)).toBe(0.9);
    expect(step(1.3 * PX_PER_PT, 1)).toBe(1.5);
    expect(step(4 * PX_PER_PT, 1)).toBe(4);
    expect(step(0.25 * PX_PER_PT, -1)).toBe(0.25);
  });
});

describe("scaled and percent", () => {
  it("multiplies and labels", () => {
    expect(scaled(PX_PER_PT, 1.5)).toBe(1.5);
    expect(scaled(PX_PER_PT, 100)).toBe(4);
    expect(percent(1.25 * PX_PER_PT)).toBe("125%");
  });
});
