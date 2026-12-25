import { describe, expect, it } from "vitest";
import { changed, holdBack, lineChanges, passageChange, sameLine } from "./edits";

/** Make every change where it says it was. */
const apply = (old: string, next: string) =>
  lineChanges(old, next).reverse().reduce((text, c) => {
    expect(text.slice(c.at, c.at + c.before.length)).toBe(c.before);
    return text.slice(0, c.at) + changed(c) + text.slice(c.at + c.before.length);
  }, old);

describe("lineChanges", () => {
  const doc = Array.from({ length: 40 }, (_, i) => `line ${i}`).join("\n");
  it("gives the new text, whatever changed", () => {
    for (const next of [
      doc.replace("line 20", "line twenty"), `new first\n${doc}`, `${doc}\nnew last`, doc.replace("line 5\n", ""), doc.replace("line 0", ""),
      doc.replace("line 1\n", "line 1\n\\usepackage{x}\n").replace("line 30", "changed\nand more"), doc.replace("line 10", "a").replace("line 12", "b"), "", "other",
    ]) expect(apply(doc, next)).toBe(next);
    expect(apply("", "text")).toBe("text");
    expect(lineChanges(doc, doc)).toEqual([]);
  });
  it("keeps distant changes apart, so typing between them does no harm", () => {
    const found = lineChanges(doc, doc.replace("line 1\n", "line 1\n\\usepackage{x}\n").replace("line 30", "changed"));
    expect(found).toHaveLength(2);
    expect(found[0].before).toContain("line 2");
    expect(found[0].before).not.toContain("line 9");
  });
  it("changes only the characters that differ", () => {
    expect(lineChanges("a\nsome \\foo here\nb", "a\nsome \\bar here\nb")[0].edits).toEqual([{ from: 8, to: 11, insert: "bar" }]);
  });
});

it("counts edits from the start of their passage", () => {
  const c = passageChange("One. It work well. Two.", { from: 5, to: 18 }, [{ from: 8, to: 12, insert: "works" }]);
  expect(c.before).toBe("It work well.");
  expect(changed(c)).toBe("It works well.");
});

it("follows a line to another version of the file", () => {
  const old = "a\nb\nc\nd\ne";
  expect([1, 2, 3, 4, 5].map((l) => sameLine(old, "a\nnew\nb\nc\nE\nmore", l))).toEqual([1, 3, 4, 5, 6]);
  expect(sameLine(old, "c\nd\ne", 4)).toBe(2);
  expect(sameLine(old, "c\nd\ne", 1)).toBe(1);
  expect(sameLine(old, old, 3)).toBe(3);
});

describe("holdBack", () => {
  const good = "a\nb\nc\nd\ne\nf";
  it("leaves out only the change with the error", () => {
    expect(holdBack(good, "a\nB\nc\nd\n\\sect\nf", 5, 5)).toBe("a\nB\nc\nd\ne\nf");
    expect(holdBack(good, "a\n$x\nc\nd\nE\nf", 4, 5)).toBe("a\nb\nc\nd\nE\nf");
  });
  it("takes the one at the cursor when the error has no line", () => {
    expect(holdBack(good, "a\nB\nc\nd\nE\nf", null, 2)).toBe("a\nb\nc\nd\nE\nf");
    expect(holdBack(good, "new\na\nb\nc\nd\ne\nf", 1, 1)).toBe(good);
    expect(holdBack(good, good, 3, 3)).toBe(good);
  });
});
