import { describe, expect, it } from "vitest";
import { Text } from "@codemirror/state";
import { findTrigger, commandUsage } from "./completion";
import { libraryInsertion, loadedPackages, loadedTikzLibraries } from "./packageCompletion";

describe("TikZ and pgfplots options", () => {
  it("completes options in a TikZ command's brackets", () => {
    expect(findTrigger("\\node[dr")).toMatchObject({ kind: "tikz", prefix: "dr" });
    expect(findTrigger("\\node[draw, ri")).toMatchObject({ kind: "tikz", prefix: "ri" });
    expect(findTrigger("\\node (a) at (0,0) [")).toMatchObject({ kind: "tikz", prefix: "" });
    expect(findTrigger("\\draw[->] (a) -- node[ab")).toMatchObject({ kind: "tikz", prefix: "ab" });
    expect(findTrigger("\\draw (a) to[bend")).toMatchObject({ kind: "tikz", prefix: "bend" });
    expect(findTrigger("\\begin{tikzpicture}[very th")).toMatchObject({ kind: "tikz", prefix: "very th" });
  });

  it("completes pgfplots options after an axis or \\addplot", () => {
    expect(findTrigger("\\begin{axis}[xla")).toMatchObject({ kind: "axis", prefix: "xla" });
    expect(findTrigger("\\addplot+[sm")).toMatchObject({ kind: "axis", prefix: "sm" });
  });

  it("leaves values, closed brackets and prose alone", () => {
    expect(findTrigger("\\node[right=2")).toBeNull();
    expect(findTrigger("\\node[draw] {In")).toBeNull();
    expect(findTrigger("see [1")).toBeNull();
    expect(findTrigger("\\node[draw] {Input \\tex")).toMatchObject({ kind: "command", prefix: "tex" });
  });
});

describe("loaded packages", () => {
  it("reads packages and the class, with what they load", () => {
    const p = loadedPackages(["\\documentclass[sigconf]{acmart}\n\\usepackage[binary-units]{siunitx}\n% \\usepackage{physics}\n\\usepackage{booktabs,pgfplots}"]);
    expect([...p]).toEqual(expect.arrayContaining(["acmart", "siunitx", "booktabs", "pgfplots", "tikz", "amsmath", "hyperref"]));
    expect(p.has("physics")).toBe(false);
  });

  it("reads TikZ libraries", () => {
    expect([...loadedTikzLibraries(["\\usetikzlibrary{arrows.meta, positioning}\n\\usepgflibrary{fpu}"])]).toEqual(["arrows.meta", "positioning", "fpu"]);
  });

  it("knows where a library line goes", () => {
    const doc = "\\documentclass{article}\n\\usepackage{tikz}\n\\begin{document}\n\\end{document}";
    expect(libraryInsertion(doc)).toBe(doc.indexOf("\\begin"));
    const withLib = "\\documentclass{article}\n\\usepackage{tikz}\n\\usetikzlibrary{calc}\n\\usepackage{xcolor}\n\\begin{document}";
    expect(libraryInsertion(withLib)).toBe(withLib.indexOf("\\usepackage{xcolor}"));
    expect(libraryInsertion("\\documentclass{article}\n\\begin{document}")).toBeNull();
  });
});

describe("commandUsage", () => {
  it("counts the commands a document uses", () => {
    const counts = commandUsage(Text.of(["\\cref{a} and \\cref{b}", "\\section*{X}"]));
    expect(counts.get("\\cref")).toBe(2);
    expect(counts.get("\\section*")).toBe(1);
  });
});
