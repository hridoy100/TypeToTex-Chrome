import { describe, expect, it } from "vitest";
import { carryDir, engineFromMagicComment, OUT_DIR, partDocument } from "./compiler";

// Chrome refuses these as names in real folders (Windows device names, on every OS).
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

describe("compiler", () => {
  it("keeps build state out of names Chrome refuses", () => {
    for (const part of `${carryDir("main")}`.split("/")) expect(part).not.toMatch(RESERVED);
    expect(carryDir("main").startsWith(`${OUT_DIR}/`)).toBe(true);
  });

  it("reads the engine from a magic comment", () => {
    expect(engineFromMagicComment("% !TeX program = xelatex\n\\documentclass{article}")).toBe("xelatex");
    expect(engineFromMagicComment("%!TEX TS-program = lualatex\n")).toBe("lualatex");
    expect(engineFromMagicComment("\\documentclass{article}\n% !TeX program = xelatex")).toBeNull();
  });

  it("builds a part document from the preamble", () => {
    expect(partDocument("\\documentclass{article}\n\\usepackage{x}\n\\begin{document}\nbody\n\\end{document}", "chapters/intro.tex"))
      .toBe("\\documentclass{article}\n\\usepackage{x}\n\\begin{document}\n\\input{chapters/intro}\n\\end{document}\n");
    expect(partDocument("no document here", "a.tex")).toBeNull();
  });
});
