import { describe, expect, it } from "vitest";
import { guessEngine, mainCandidates } from "./project";

describe("mainCandidates", () => {
  it("prefers main.tex, then top-level documents", () => {
    const files = new Map([
      ["chapters/intro.tex", "\\section{Intro}"],
      ["paper.tex", "\\documentclass{article}"],
      ["main.tex", "\\documentclass{article}"],
      ["old/draft.tex", "\\documentclass{article}"],
    ]);
    expect(mainCandidates(files)).toEqual(["main.tex", "paper.tex", "old/draft.tex"]);
  });

  it("ignores a \\documentclass that is commented out", () => {
    const files = new Map([
      ["notes.tex", "% \\documentclass{article}"],
      ["thesis.tex", "\\documentclass{report}"],
    ]);
    expect(mainCandidates(files)).toEqual(["thesis.tex"]);
  });
});

describe("guessEngine", () => {
  it("follows a magic comment", () => {
    expect(guessEngine("% !TeX program = xelatex\n\\documentclass{article}")).toBe("xelatex");
  });
  it("picks XeLaTeX for fontspec", () => {
    expect(guessEngine("\\documentclass{article}\n\\usepackage{fontspec}")).toBe("xelatex");
    expect(guessEngine("\\documentclass{article}\n% \\usepackage{fontspec}")).toBe("pdflatex");
  });
  it("defaults to pdfLaTeX", () => {
    expect(guessEngine("\\documentclass{acmart}\n\\usepackage{tikz}")).toBe("pdflatex");
  });
});
