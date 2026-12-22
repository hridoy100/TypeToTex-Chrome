import { describe, expect, it } from "vitest";
import { PAPER_FIGURES } from "./paper-cases";
import { FIGURES } from "./figure-cases";
import { HARD_FIGURES } from "./hard-figures";
import { scoreFigure } from "./score";

describe("questions about figures from papers", () => {
  const all = PAPER_FIGURES.flatMap((f) => f.questions.map((q) => ({ ...q, id: f.id })));
  it("takes every right answer, and only a refusal where there is none", () => {
    expect(all.filter((q) => !scoreFigure(q, q.right!).ok).map((q) => `${q.id}: ${q.q}`)).toEqual([]);
    expect(all.filter((q) => scoreFigure(q, "It is 777.").ok).map((q) => `${q.id}: ${q.q}`)).toEqual([]);
  });
  it("never takes a refusal where the figure has the answer", () => {
    const everything = [...PAPER_FIGURES, ...HARD_FIGURES, ...FIGURES].flatMap((f) => f.questions).filter((q) => q.kind !== "absent");
    expect(everything.filter((q) => scoreFigure(q, "The figure doesn't show that.").ok).map((q) => q.q)).toEqual([]);
    expect(scoreFigure(everything.find((q) => /token representations go into/.test(q.q))!, "No, they do not go into the encoder.").ok).toBe(true);
    expect(scoreFigure(everything.find((q) => /BoSsNet have at 100%/.test(q.q))!, "The chart doesn't show exact values, but it is about 44.").ok).toBe(true);
  });
});
