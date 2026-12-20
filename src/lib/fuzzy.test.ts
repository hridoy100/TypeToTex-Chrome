import { describe, expect, it } from "vitest";
import { fuzzyFilter, fuzzyScore } from "./fuzzy";

describe("fuzzy", () => {
  it("requires characters in order", () => {
    expect(fuzzyScore("cmp", "Compile")).not.toBeNull();
    expect(fuzzyScore("pmc", "Compile")).toBeNull();
  });

  it("ranks word-start and consecutive matches first", () => {
    const items = ["chapters/method.tex", "main.tex", "figures/matrix.tex"];
    expect(fuzzyFilter("main", items, (s) => s)[0]).toBe("main.tex");
    expect(fuzzyFilter("meth", items, (s) => s)).toEqual(["chapters/method.tex"]);
  });

  it("returns everything for an empty query", () => {
    expect(fuzzyFilter("", ["a", "b"], (s) => s)).toEqual(["a", "b"]);
  });
});
