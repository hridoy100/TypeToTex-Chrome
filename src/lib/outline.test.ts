import { describe, expect, it } from "vitest";
import { outline } from "./outline";

describe("outline", () => {
  it("lists headings with level and line", () => {
    const doc = "\\chapter{Intro}\ntext\n\\section[Short]{Long \\emph{title}}\n\\subsection*{Aside}\n";
    expect(outline(doc)).toEqual([
      { level: 1, title: "Intro", line: 1 },
      { level: 2, title: "Long title", line: 3 },
      { level: 3, title: "Aside", line: 4 },
    ]);
  });

  it("ignores commented headings but not escaped percent signs", () => {
    const doc = "% \\section{Old}\n\\section{Growth of 50\\% }\n";
    expect(outline(doc).map((i) => i.title)).toEqual(["Growth of 50\\%"]);
  });

  it("handles nested braces and skips runaway arguments", () => {
    expect(outline("\\section{A {B} C}")[0].title).toBe("A {B} C");
    expect(outline("\\section{never closed\n\nmore")).toEqual([]);
  });
});
