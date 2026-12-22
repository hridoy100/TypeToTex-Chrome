import { describe, expect, it } from "vitest";
import { appendTo, blockAfter, boxProblem, cutOut, isIncluded, minipages, movableParts, moveProblem, offeredBlock, pathProblem, resize, resizeTarget, suggestPath, wholeRange } from "./blocks";

const r = String.raw;
const at = (s: string, what: string) => ({ from: s.indexOf(what), to: s.indexOf(what) });
const sel = (s: string, a: string, b = a) => ({ from: s.indexOf(a), to: s.indexOf(b) + b.length });
const target = (s: string, range: { from: number; to: number }) => {
  const f = resizeTarget(s, range);
  if (!f.target) throw new Error(f.problem);
  return f.target;
};

const FIGURE = r`Text.
\begin{figure}
  \centering
  \begin{tikzpicture}
    \draw (0,0) -- (1,1);
  \end{tikzpicture}
  \caption{A line}
  \label{fig:my-line}
\end{figure}
More.`;

describe("resize", () => {
  it("boxes what's in a figure, not the figure", () => {
    const out = resize(FIGURE, target(FIGURE, at(FIGURE, "\\caption")), 100).source;
    expect(out).toContain(r`  \centering
  \resizebox{\linewidth}{!}{%
    \begin{tikzpicture}
      \draw (0,0) -- (1,1);
    \end{tikzpicture}%
  }
  \caption{A line}`);
    // Again changes the width; its own size takes the box off and gives the first text back.
    const again = target(out, at(out, "\\caption"));
    expect(again.percent).toBe(100);
    expect(resize(out, again, 50).source).toContain(r`\resizebox{0.5\linewidth}{!}{%`);
    expect(resize(out, again, null).source).toBe(FIGURE);
  });

  it("does the same with the whole figure selected", () => {
    const t = target(FIGURE, sel(FIGURE, "\\begin{figure}", "\\end{figure}"));
    expect(FIGURE.slice(t.from)).toMatch(/^\\begin\{tikzpicture\}/);
  });

  it("sets an image's own width and keeps its other options", () => {
    const s = r`\begin{figure}\includegraphics[scale=0.5, trim={0 1cm 0 0}, clip]{a.png}\end{figure}`;
    const out = resize(s, target(s, at(s, "a.png")), 75).source;
    expect(out).toBe(r`\begin{figure}\includegraphics[width=0.75\linewidth, trim={0 1cm 0 0}, clip]{a.png}\end{figure}`);
    expect(target(out, at(out, "a.png")).percent).toBe(75);
  });

  it("asks which one when there are several", () => {
    const s = "\\begin{figure}\n\\includegraphics{a}\n\\includegraphics{b}\n\\end{figure}";
    expect(resizeTarget(s, at(s, "\\begin")).problem).toContain("2 things");
    expect(target(s, at(s, "{b}"))).toMatchObject({ from: s.lastIndexOf("\\includegraphics") });
  });

  it("puts selected paragraphs in a minipage", () => {
    const s = "One line\nand another.\n";
    expect(resize(s, target(s, sel(s, "One", "another.")), 50).source).toBe("\\resizebox{0.5\\linewidth}{!}{%\n  \\begin{minipage}{\\linewidth}\n    One line\n    and another.\n  \\end{minipage}%\n}\n");
  });

  it("refuses what a box can't hold", () => {
    for (const s of [r`\section{A} text`, "\\begin{lstlisting}\nx\n\\end{lstlisting}", "\\begin{longtable}{l}\na\n\\end{longtable}"]) {
      expect(resizeTarget(s, { from: 0, to: s.length }).target).toBeNull();
    }
    expect(boxProblem(FIGURE)).not.toBe("");
    expect(boxProblem(r`\begin{tabular}{l}a\end{tabular}`)).toBe("");
  });
});

describe("blockAfter", () => {
  it("finds the table on the next line, or in the figure there", () => {
    const s = "\\res\n\\begin{tabular}{l}\na\n\\end{tabular}";
    expect(blockAfter(s, 0, 4)).toMatchObject({ from: 5, to: s.length });
    const f = `\\res\n${FIGURE.slice(6)}`;
    expect(blockAfter(f, 0, 4)!.from).toBe(f.indexOf("\\begin{tikzpicture}"));
  });
  it("leaves text, and things that are in a box already, alone", () => {
    expect(blockAfter("\\res some text", 0, 4)).toBeNull();
    expect(blockAfter("\\res\n\n\\begin{tabular}{l}a\\end{tabular}", 0, 4)).toBeNull();
  });
});

describe("move", () => {
  it("leaves \\input in its place and takes the indentation off", () => {
    const [figure, tikz] = movableParts(FIGURE, at(FIGURE, "\\draw"));
    expect([figure.name, tikz.name]).toEqual(["figure", "tikzpicture"]);
    expect(cutOut(FIGURE, figure, "figures/my-line").source).toBe("Text.\n\\input{figures/my-line}\nMore.");
    const cut = cutOut(FIGURE, tikz, "tikz/x");
    expect(cut.text).toBe("\\begin{tikzpicture}\n  \\draw (0,0) -- (1,1);\n\\end{tikzpicture}%\n");
    expect(cut.source).toContain("  \\centering\n  \\input{tikz/x}\n  \\caption");
    expect(cut.line).toBe(4);
  });

  it("leaves nothing when the file is read already", () => {
    const [figure] = movableParts(FIGURE, at(FIGURE, "\\draw"));
    expect(cutOut(FIGURE, figure, null).source).toBe("Text.\nMore.");
    expect(isIncluded("a/b.tex", ["\\input{a/b}"])).toBe(true);
    expect(isIncluded("a/b.tex", ["% \\input{a/b}"])).toBe(false);
  });

  it("grows a selection to whole environments and groups", () => {
    const s = r`a \textbf{bold text} b`;
    expect(wholeRange(s, sel(s, "text}")).to).toBe(s.indexOf(" b"));
    expect(wholeRange(FIGURE, sel(FIGURE, "\\draw (0,0) -- (1,1);", "\\caption{A line}"))).toEqual({ from: FIGURE.indexOf("\\begin{tikzpicture}"), to: FIGURE.indexOf("\n  \\label") });
    expect(wholeRange(s, { from: 0, to: 1 })).toEqual({ from: 0, to: 1 });
  });

  it("grows a selection to whole words and commands", () => {
    const s = "Some text and \\alpha here";
    expect(s.slice(wholeRange(s, sel(s, "me te")).from, wholeRange(s, sel(s, "me te")).to)).toBe("Some text");
    expect(wholeRange(s, sel(s, "pha h")).from).toBe(s.indexOf("\\alpha"));
  });

  it("keeps a word joined to what follows it", () => {
    const s = "see this, now";
    expect(cutOut(s, sel(s, "this"), "x").text).toBe("this%\n");
  });

  it("keeps a listing's indentation", () => {
    const s = "  \\begin{lstlisting}\n  x\n  \\end{lstlisting}";
    expect(cutOut(s, movableParts(s, { from: 4, to: 4 })[0], "x").text).toBe(`${s.trimStart()}\n`);
  });

  it("refuses the document itself", () => {
    const s = "\\documentclass{article}\n\\begin{document}\nHi\n\\end{document}";
    expect(moveProblem(s, { from: 0, to: s.length })).not.toBe("");
    expect(movableParts(s, at(s, "Hi"))).toEqual([]);
  });

  it("suggests a free name in the project's folder", () => {
    const figure = FIGURE.slice(6);
    expect(suggestPath(figure, [])).toBe("figures/my-line.tex");
    expect(suggestPath(figure, ["figs/a.png", "figs/my-line.tex"])).toBe("figs/my-line-2.tex");
    expect(suggestPath("\\section{Related Work}\n", [])).toBe("sections/related-work.tex");
    expect(pathProblem("figures/my line.tex")).not.toBe("");
    expect(pathProblem("../x.tex")).not.toBe("");
    expect(pathProblem("figures/a.tex")).toBe("");
  });

  it("adds to the end of a file", () => {
    expect(appendTo("a\n", "b\n")).toBe("a\n\nb\n");
    expect(appendTo("", "b\n")).toBe("b\n");
  });
});

it("offers the tools for the outermost float", () => {
  expect(offeredBlock(FIGURE, FIGURE.indexOf("\\draw"))?.env).toBe("figure");
  expect(offeredBlock(FIGURE, 0)).toBeNull();
});

it("writes two minipages that stay side by side", () => {
  const two = minipages("figure", true);
  expect(two.match(/\\begin\{minipage\}/g)).toHaveLength(2);
  expect(two).toContain("\\end{minipage}\\hfill\n\\begin{minipage}");
  expect(two).toContain("\\Description{");
  expect(minipages(null, true)).not.toContain("caption");
});
