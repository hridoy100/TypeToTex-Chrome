import { describe, expect, it } from "vitest";
import { textChanges, type TextChange } from "./diff";

/** Apply changes given in old-text offsets, last first so earlier offsets stay valid. */
function apply(text: string, changes: TextChange[]): string {
  for (const c of [...changes].sort((x, y) => y.from - x.from)) text = text.slice(0, c.from) + c.insert + text.slice(c.to);
  return text;
}

describe("textChanges", () => {
  it("is empty for equal texts", () => {
    expect(textChanges("a\nb", "a\nb")).toEqual([]);
  });

  it("keeps a package added to the preamble apart from a fix far below", () => {
    const body = Array.from({ length: 50 }, (_, i) => `line ${i}`);
    const before = ["\\documentclass{article}", "\\usepackage{tikz}", "\\begin{document}", ...body, "\\begin{figure}[!ht", "\\end{figure}"].join("\n");
    const after = ["\\documentclass{article}", "\\usepackage{tikz}", "\\usepackage{float}", "\\begin{document}", ...body, "\\begin{figure}[!ht]", "\\end{figure}"].join("\n");
    const changes = textChanges(before, after);
    expect(changes).toHaveLength(2);
    expect(changes[0].insert).toBe("\\usepackage{float}\n");
    expect(changes[1].insert).toBe("\\begin{figure}[!ht]");
    expect(apply(before, changes)).toBe(after);
  });

  it("turns any text into any other", () => {
    const words = ["a", "b", "c", "", "d"];
    let seed = 7;
    const rand = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) % n);
    const make = () => Array.from({ length: rand(8) }, () => words[rand(words.length)]).join("\n");
    for (let k = 0; k < 2000; k++) {
      const before = make();
      const after = make();
      expect(apply(before, textChanges(before, after))).toBe(after);
    }
  });
});
