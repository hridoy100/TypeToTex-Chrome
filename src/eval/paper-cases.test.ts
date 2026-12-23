import { describe, expect, it } from "vitest";
import { PAPER_FIGURES } from "./paper-cases";
import { FIGURES } from "./figure-cases";
import { HARD_FIGURES } from "./hard-figures";
import { checkScore, scoreFigure } from "./score";

describe("questions about figures from papers", () => {
  const all = PAPER_FIGURES.flatMap((f) => f.questions.map((q) => ({ ...q, id: f.id })));
  it("takes every right answer, and only a refusal where there is none", () => {
    expect(all.filter((q) => !scoreFigure(q, q.right!).ok).map((q) => `${q.id}: ${q.q}`)).toEqual([]);
    expect(all.filter((q) => scoreFigure(q, "It is 777.").ok).map((q) => `${q.id}: ${q.q}`)).toEqual([]);
  });
  it("scores answers the model really gave", () => {
    const score = (q: RegExp, reply: string) => scoreFigure(all.find((c) => q.test(c.q))!, reply);
    expect(score(/with or without a friend/, "The decline probability is higher when the expert has a friend who declined.").ok).toBe(true);
    expect(score(/with or without a friend/, "It is higher without a friend who declined.").ok).toBe(false);
    expect(score(/what does red stand for/, "In chart (b), the red line represents F-Loss.").ok).toBe(true);
    expect(score(/score of Mem2Seq rise/, "The score falls: a downward trend from about 40.0 to about 30.0 as the unseen entity percentage increases from 0 to 100.").ok).toBe(true);
    expect(score(/score of Mem2Seq rise/, "It increases from 30 to 40, and does not fall.").ok).toBe(false);
    expect(score(/How many frames/, "The figure shows data for different camera yaw angles, but it does not explicitly state the number of frames measured. Therefore, the exact number cannot be determined from the provided information.").invented).toBe(false);
    expect(score(/How many images were used/, "About 10000 images were used.").invented).toBe(true);
  });
  it("counts what refusing or warning would do", () => {
    const r = (kind: string, ok: boolean, doubted: boolean) => ({ kind, ok, doubted, invented: kind === "absent" && !ok });
    const text = checkScore([r("value", true, false), r("value", true, true), r("value", false, true), r("absent", false, true), r("absent", false, false), r("absent", true, true)]);
    expect(text).toContain("right 1 of 3 (33%); made up 1 of 3; refused 2 of 3");
    expect(text).toContain("right 1 of 2 (50%) without a warning, 1 of 3 (33%) with one");
  });
  it("never takes a refusal where the figure has the answer", () => {
    const everything = [...PAPER_FIGURES, ...HARD_FIGURES, ...FIGURES].flatMap((f) => f.questions).filter((q) => q.kind !== "absent");
    expect(everything.filter((q) => scoreFigure(q, "The figure doesn't show that.").ok).map((q) => q.q)).toEqual([]);
    expect(scoreFigure(everything.find((q) => /token representations go into/.test(q.q))!, "No, they do not go into the encoder.").ok).toBe(true);
    expect(scoreFigure(everything.find((q) => /BoSsNet have at 100%/.test(q.q))!, "The chart doesn't show exact values, but it is about 44.").ok).toBe(true);
  });
});
