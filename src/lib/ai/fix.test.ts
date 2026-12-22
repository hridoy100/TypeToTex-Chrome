import { describe, expect, it } from "vitest";
import type { Diagnostic } from "../api";
import { addPackage, adviceFor, braceFix, documentFix, isWholeDocument, missingTikzLibrary, tikzLibraryFix, applyProposal, excerpt, fixable, focusLine, isLoaded, judge, lineShift, loadedPackages, missingPackage, fileCandidates, missingFile, missingFileFix, parseReply, preambleInputs, proposalFromReply, structureExcerpt, structureFix, proposalsFromReply, ruleFix, userPrompt } from "./fix";
import { localOrigin } from "./models";

const err = (message: string, line: number | null = 7, file: string | null = "main.tex"): Diagnostic => ({ severity: "error", file, line, message });

const doc = [
  "\\documentclass{article}", // 1
  "\\usepackage{amsmath} % maths", // 2
  "% \\usepackage{graphicx}", // 3
  "\\begin{document}", // 4
  "Hello.", // 5
  "", // 6
  "\\includegraphics{cat}", // 7
  "\\end{document}", // 8
].join("\n");

describe("missing packages", () => {
  it("reads loaded packages, ignoring comments", () => {
    expect(loadedPackages(doc)).toEqual(["amsmath"]);
    expect(loadedPackages("\\usepackage[utf8]{inputenc}\n\\usepackage{a, b}")).toEqual(["inputenc", "a", "b"]);
  });

  it("names the package for an undefined command or environment", () => {
    expect(missingPackage(err('Undefined control sequence. (near "\\includegraphics")'))).toBe("graphicx");
    expect(missingPackage(err('Undefined control sequence. (near "$x \\in \\mathbb")'))).toBe("amssymb");
    expect(missingPackage(err("LaTeX Error: Environment tikzpicture undefined."))).toBe("tikz");
    expect(missingPackage(err('Undefined control sequence. (near "\\mymacro")'))).toBeNull();
  });

  it("adds \\usepackage after the last one in the preamble", () => {
    const out = addPackage(doc, "graphicx")!.split("\n");
    expect(out[2]).toBe("\\usepackage{graphicx}");
    expect(out[4]).toBe("\\begin{document}");
    expect(addPackage("Hello", "x")).toBeNull();
  });

  it("loads lmodern for the missing-fonts hint, which has no line", () => {
    const hint = { severity: "error" as const, file: null, line: null, message: "This document needs fonts that aren't bundled (T1 or TS1, used by list bullets among others). Add \\usepackage{lmodern} to the preamble." };
    expect(fixable(hint)).toBe(true);
    expect(ruleFix(hint, "main.tex", doc)?.usePackage).toBe("lmodern");
  });

  it("offers a rule fix only when the package isn't loaded", () => {
    const d = err('Undefined control sequence. (near "\\includegraphics")');
    expect(ruleFix(d, "main.tex", doc)?.usePackage).toBe("graphicx");
    expect(ruleFix(d, "main.tex", doc.replace("\\usepackage{amsmath}", "\\usepackage{graphicx}"))).toBeNull();
    expect(ruleFix(err('Undefined control sequence. (near "\\text")'), "main.tex", doc)).toBeNull();
  });
});

describe("model replies", () => {
  const source = ["a", "b", "\\frac{1}{2", "c", "d"].join("\n");
  const ex = excerpt(source, 3, 2, 2);

  it("cuts an excerpt around the line", () => {
    expect(ex).toEqual({ start: 1, end: 5, lines: ["a", "b", "\\frac{1}{2", "c", "d"] });
    expect(excerpt(source, 1, 1, 1)).toEqual({ start: 1, end: 2, lines: ["a", "b"] });
  });

  it("reads the code block, explanation and package", () => {
    const r = parseReply("Sure!\n```latex\n\\textbf{x}\n\\frac{1}{2}\n```\nExplanation: Missing brace.\nPackage: none");
    expect(r).toEqual({ explanation: "Missing brace.", fixed: "\\textbf{x}\n\\frac{1}{2}", package: "" });
    expect(parseReply("```\nx\n```\nExplanation: y\nPackage: \\usepackage{bm}")?.package).toBe("bm");
    expect(parseReply("```\nx\n```\nExplanation: Wrong end. Package: none")?.explanation).toBe("Wrong end.");
    expect(parseReply("Explanation: nothing")).toBeNull();
    // Bare lines with no code block (seen with Qwen2.5 Coder 0.5B).
    expect(parseReply("a\n\\frac{1}{2}\nExplanation: brace")).toMatchObject({ fixed: "a\n\\frac{1}{2}\n", explanation: "brace" });
  });

  const reply = (fixed: string) => ({ explanation: "Fix.", fixed, package: "" });

  it("narrows a full echo to the lines that changed", () => {
    const p = proposalFromReply(reply("a\nb\n\\frac{1}{2}\nc\nd"), "main.tex", ex)!;
    expect(p).toMatchObject({ start: 3, end: 3, original: ["\\frac{1}{2"], replacement: ["\\frac{1}{2}"], usePackage: null });
  });

  it("places a reply that leaves out the lines around the change", () => {
    expect(proposalFromReply(reply("\\frac{1}{2}"), "main.tex", ex)).toMatchObject({ start: 3, end: 3, original: ["\\frac{1}{2"], replacement: ["\\frac{1}{2}"] });
    expect(proposalFromReply(reply("b\n\\frac{1}{2}"), "main.tex", ex)).toMatchObject({ start: 3, end: 3 });
  });

  it("handles a mismatched environment from a partial reply (seen with Qwen2.5 Coder)", () => {
    const lines = ["Energy.", "", "\\begin{itemize}", "  \\item One", "  \\item Two", "\\end{enumerate}", "", "More."];
    const e = excerpt(lines.join("\n"), 6);
    const p = proposalFromReply(reply("\\begin{itemize}\n  \\item One\n  \\item Two\n\\end{itemize}"), "main.tex", e)!;
    expect(p).toMatchObject({ start: 6, end: 6, original: ["\\end{enumerate}"], replacement: ["\\end{itemize}"] });
  });

  it("doesn't delete context the model skipped (seen with Qwen2.5 Coder)", () => {
    const lines = ["\\documentclass{article}", "\\usepackage{amsmath}", "\\begin{document}", "Energy is E = mc^2 in physics.", "", "\\begin{itemize}"];
    const e = excerpt(lines.join("\n"), 4);
    const p = proposalFromReply(reply("Energy is $E = mc^2$ in physics."), "main.tex", e)!;
    expect(p).toMatchObject({ start: 4, end: 4, original: ["Energy is E = mc^2 in physics."], replacement: ["Energy is $E = mc^2$ in physics."] });
  });

  it("keeps the original indentation of an edited line", () => {
    const e = excerpt("a\n    \\item x^2\nb", 2);
    expect(proposalFromReply(reply("\\item $x^2$"), "main.tex", e)?.replacement).toEqual(["    \\item $x^2$"]);
  });

  it("renames the \\end when the model renames only the \\begin (seen with Qwen2.5 Coder 1.5B)", () => {
    const e = excerpt(["Intro.", "", "\\begin{itemze}", "  \\item One", "\\end{itemze}", "", "End."].join("\n"), 3);
    const p = proposalFromReply(reply("\\begin{itemize}"), "main.tex", e)!;
    expect(p).toMatchObject({ start: 3, end: 5, replacement: ["\\begin{itemize}", "  \\item One", "\\end{itemize}"] });
  });

  it("pairs a one-line reply with the line asked about (seen with Qwen2.5 Coder 7B)", () => {
    const e = excerpt(["Intro.", "", "\\begin{itemize}", "  \\item One", "\\end{enumerate}", "", "End."].join("\n"), 5);
    expect(proposalsFromReply(reply("\\end{itemize}"), "main.tex", e, 5).at(-1)).toMatchObject({ start: 5, end: 5, original: ["\\end{enumerate}"], replacement: ["\\end{itemize}"] });
  });

  it("closes an environment before \\end{document} instead of replacing it (seen with Qwen2.5 Coder 7B)", () => {
    const e = excerpt(["\\begin{itemize}", "  \\item One", "", "End.", "\\end{document}"].join("\n"), 5);
    const p = proposalsFromReply(reply("\\end{itemize}"), "main.tex", e, 5).at(-1)!;
    expect(p).toMatchObject({ start: 5, end: 4, original: [], replacement: ["\\end{itemize}"] });
    expect(applyProposal(p, "main.tex", { "main.tex": e.lines.join("\n") })!["main.tex"].split("\n").slice(-2)).toEqual(["\\end{itemize}", "\\end{document}"]);
  });

  it("doesn't count a change of indentation alone (seen with Qwen2.5 Coder 1.5B)", () => {
    const e = excerpt(["\\begin{itemize}", "  \\item One", "\\end{document}"].join("\n"), 3);
    const p = proposalsFromReply(reply("\\item One\n\\end{itemize}\n\\end{document}"), "main.tex", e, 3).at(-1)!;
    expect(p).toMatchObject({ original: [], replacement: ["\\end{itemize}"], start: 3 });
  });

  it("ignores stray code fences", () => {
    expect(proposalFromReply(reply("```latex\n\\frac{1}{2}\n```"), "main.tex", ex)).toMatchObject({ replacement: ["\\frac{1}{2}"] });
  });

  it("adds a line between others", () => {
    const p = proposalFromReply(reply("b\n\\frac{1}{2\n}\nc"), "main.tex", ex)!;
    expect(p).toMatchObject({ start: 4, end: 3, original: [], replacement: ["}"] });
    expect(applyProposal(p, "main.tex", { "main.tex": source })?.["main.tex"]).toBe("a\nb\n\\frac{1}{2\n}\nc\nd");
  });

  it("rejects replies that change nothing, rewrite everything or add a preamble", () => {
    expect(proposalFromReply(reply(source), "main.tex", ex)).toBeNull();
    expect(proposalFromReply(reply("completely\nunrelated\ntext here"), "main.tex", ex)).toBeNull();
    expect(proposalFromReply(reply("This error happens because the brace is missing in the fraction."), "main.tex", ex)).toBeNull();
  });

  it("drops a document frame the model echoed around its fix (seen with Qwen2.5 Coder 1.5B)", () => {
    const p = proposalFromReply(reply("\\documentclass{article}\n\\begin{document}\nb\n\\frac{1}{2}\n\\end{document}"), "main.tex", ex)!;
    expect(p).toMatchObject({ start: 3, end: 3, original: ["\\frac{1}{2"], replacement: ["\\frac{1}{2}"] });
  });

  it("moves an added \\usepackage line to the preamble", () => {
    const p = proposalFromReply(reply("\\usepackage{xcolor}\nb\n\\frac{1}{2}"), "main.tex", ex)!;
    expect(p).toMatchObject({ usePackage: "xcolor", replacement: ["\\frac{1}{2}"] });
  });

  it("offers the change nearest the error on its own first", () => {
    const lines = ["a & b & c \\\\", "\\end{tabular}", "", "\\beign{center}"];
    const e = excerpt(lines.join("\n"), 1);
    const ps = proposalsFromReply(reply("a & b \\\\\n\\end{tabular}\n\n\\begin{center}"), "main.tex", e, 1);
    expect(ps).toHaveLength(2);
    expect(ps[0]).toMatchObject({ start: 1, end: 1, replacement: ["a & b \\\\"] });
    expect(ps[1]).toMatchObject({ start: 1, end: 4 });
  });

  it("applies a proposal, and refuses when the lines have changed", () => {
    const p = proposalFromReply(reply("a\nb\n\\frac{1}{2}\nc\nd"), "main.tex", ex)!;
    expect(applyProposal(p, "main.tex", { "main.tex": source })?.["main.tex"]).toBe("a\nb\n\\frac{1}{2}\nc\nd");
    expect(applyProposal(p, "main.tex", { "main.tex": source.replace("\\frac{1}{2", "\\frac{3}{4") })).toBeNull();
  });

  it("puts a package into the main file when the error is in another", () => {
    const rule = ruleFix(err('Undefined control sequence. (near "\\includegraphics")', 3, "ch1.tex"), "main.tex", doc)!;
    const out = applyProposal(rule, "main.tex", { "main.tex": doc, "ch1.tex": "x" })!;
    expect(Object.keys(out)).toEqual(["main.tex"]);
    expect(loadedPackages(out["main.tex"])).toContain("graphicx");
  });
});

describe("the prompt", () => {
  it("says what common errors mean", () => {
    expect(adviceFor(err("Missing $ inserted."))).toContain("$");
    expect(adviceFor(err("\\begin{itemize} on input line 6 ended by \\end{enumerate}."))).toContain("don't match");
    expect(adviceFor(err("Something new."))).toBeNull();
  });

  it("ends with the instruction, not a code block to copy", () => {
    const e = excerpt("a\nx^2\nb", 2);
    const prompt = userPrompt(err("Missing $ inserted.", 2), "main.tex", e, []);
    expect(prompt.trim().split("\n").at(-1)).toBe("Now write the corrected line 2. It must differ from the original.");
    expect(prompt).toContain("What it usually means:");
  });

  it("points at the paragraph's last line when TeX stopped at the blank line after it", () => {
    const e = excerpt("a\nThe value $x + y is positive.\n\nb", 3, 4, 3);
    expect(focusLine(e, 3)).toBe(2);
    expect(focusLine(e, 4)).toBe(4);
  });
});

describe("judging the check build", () => {
  const target = err('Undefined control sequence. (near "\\frac{1}{2")', 10);
  const other = err("Missing $ inserted.", 20);

  it("is fixed when the error is gone and nothing new appears", () => {
    expect(judge(target, [target, other], [other]).kind).toBe("fixed");
  });

  it("is failed when the same error is still near the same line", () => {
    expect(judge(target, [target], [{ ...target, message: 'Undefined control sequence. (near "x")', line: 11 }]).kind).toBe("failed");
  });

  it("follows the line down when the fix added lines above it", () => {
    const moved = { ...target, line: 15 };
    expect(judge(target, [target], [moved], 5).kind).toBe("failed");
    expect(judge(target, [target], [moved], 0).kind).toBe("failed");
    expect(judge(target, [target, moved], [moved], 0).kind).toBe("fixed");
  });

  it("is partial when new errors appear", () => {
    const v = judge(target, [target], [err("Extra }, or forgotten $.", 30)]);
    expect(v.kind).toBe("partial");
  });

  it("counts a package line added above the error", () => {
    const rule = ruleFix(err('Undefined control sequence. (near "\\includegraphics")'), "main.tex", doc)!;
    const after = applyProposal(rule, "main.tex", { "main.tex": doc })!;
    expect(lineShift(rule, err("x", 7), "main.tex", { "main.tex": doc }, after)).toBe(1);
  });
});

describe("local servers", () => {
  it("allows only this computer", () => {
    expect(localOrigin("http://localhost:11434/v1")).toBe("http://localhost/*");
    expect(localOrigin("http://127.0.0.1:1234/v1")).toBe("http://127.0.0.1/*");
    expect(localOrigin("https://api.example.com/v1")).toBeNull();
    expect(localOrigin("not a url")).toBeNull();
  });
});

describe("packages already loaded", () => {
  it("counts a package loaded by another (pgfplots loads tikz)", () => {
    expect(isLoaded("tikz", ["pgfplots"])).toBe(true);
    expect(isLoaded("tikz", ["graphicx"])).toBe(false);
  });

  it("finds preamble files the main file inputs, not those in the body", () => {
    const main = "\\documentclass{article}\n\\input{preamble}\n% \\input{old}\n\\include{defs.sty}\n\\begin{document}\n\\input{chapter1}\n\\end{document}";
    expect(preambleInputs(main)).toEqual(["preamble.tex", "defs.sty"]);
  });

  it("offers no rule fix for a package loaded in a preamble file", () => {
    const d: Diagnostic = { file: "main.tex", line: 5, severity: "error", message: "Undefined control sequence. (near \"\\includegraphics\")" };
    const main = "\\documentclass{article}\n\\input{preamble}\n\\begin{document}\n\n\\includegraphics{x}\n\\end{document}";
    expect(ruleFix(d, "main.tex", main)).not.toBeNull();
    expect(ruleFix(d, "main.tex", main, ["\\usepackage{graphicx}"])).toBeNull();
  });
});

describe("structure fixes", () => {
  const source = [
    "\\begin{document}", // 1
    "\\begin{figure}[tbp]", // 2
    "  \\centering", // 3
    "  \\caption{\\textbf{Taxonomy.} Each study", // 4
    "    is listed by first author.}", // 5
    "  \\label{fig:taxonomy}", // 6
    "", // 7
    "% ------------------------------------", // 8
    "\\subsection{Admission Control}", // 9
    "Text.", // 10
    "\\end{document}", // 11
  ].join("\n");
  const d: Diagnostic = { severity: "error", file: "main.tex", line: 2, message: "\\begin{figure} is never closed: a new section starts at line 9." };

  it("adds \\end{figure} after the figure's last line, indented like its \\begin", () => {
    const p = structureFix(d, source)!;
    expect(p).toMatchObject({ start: 7, end: 6, original: [], replacement: ["\\end{figure}"], source: "rule" });
    expect(p.explanation).toContain("line 6 (\\label{fig:taxonomy})");
    const fixed = applyProposal(p, "main.tex", { "main.tex": source })!["main.tex"].split("\n");
    expect(fixed.slice(5, 8)).toEqual(["  \\label{fig:taxonomy}", "\\end{figure}", ""]);
  });

  it("adds a missing \\begin{figure} before the figure's first line", () => {
    const s = ["Text.", "", "\\centering", "\\caption{A.}", "\\end{figure}"].join("\n");
    const p = structureFix({ severity: "error", file: "main.tex", line: 5, message: "\\end{figure} has no matching \\begin{figure}: there is no \\begin{figure} before it." }, s)!;
    expect(applyProposal(p, "main.tex", { "main.tex": s })!["main.tex"].split("\n")).toEqual(["Text.", "", "\\begin{figure}", "\\centering", "\\caption{A.}", "\\end{figure}"]);
  });

  it("shows the model the whole environment and asks for it back with the \\end added", () => {
    const ex = structureExcerpt(d, source)!;
    expect([ex.start, ex.end]).toEqual([1, 9]);
    const prompt = userPrompt(d, "main.tex", ex, []);
    expect(prompt).toMatch(/What it usually means: The environment has no \\end/);
    expect(prompt.trim().split("\n").at(-1)).toBe("Now write lines 1 to 9 again, unchanged except with \\end{figure} added on its own line right after the last line that belongs to the figure.");
  });

  it("turns such a reply into the inserted line", () => {
    const ex = structureExcerpt(d, source)!;
    const lines = ex.lines.slice();
    lines.splice(6, 0, "\\end{figure}");
    const p = proposalsFromReply(parseReply("```latex\n" + lines.join("\n") + "\n```\nExplanation: closes it.")!, "main.tex", ex, d.line).at(-1)!;
    expect(p).toMatchObject({ start: 7, end: 6, original: [], replacement: ["\\end{figure}"] });
  });
});

describe("missing files", () => {
  const files = ["main.tex", "references.bib", "fig/three-levels-of-change.png", "fig/tsn-layer.png", "tikz/taxonomy.tikz", "fig/old/three-levels-of-change.png"];
  const err = (message: string, line = 2): Diagnostic => ({ severity: "error", file: "main.tex", line, message });

  it("finds the file in the folder the project has, not one the model invents (seen with Chrome's built-in model)", () => {
    const source = "\\begin{figure}\n  \\includegraphics[width=0.7\\linewidth]{three-levels-of-change.png}\n\\end{figure}";
    const p = missingFileFix(err("Package pdftex.def Error: File `three-levels-of-change.png' not found: using draft setting."), source, files, "main.tex", [source, "\\includegraphics{fig/tsn-layer.png}"])!;
    expect(p.replacement).toEqual(["  \\includegraphics[width=0.7\\linewidth]{fig/three-levels-of-change.png}"]);
    expect(p.explanation).toBe("three-levels-of-change.png is at fig/three-levels-of-change.png. Other files that might be meant: fig/old/three-levels-of-change.png.");
  });

  it("prefers the folder the document already takes files from", () => {
    expect(fileCandidates("a.png", ["x/a.png", "fig/a.png"], ["\\includegraphics{fig/b.png}"])[0]).toBe("fig/a.png");
  });

  it("fixes a typo in the name, and keeps a left-off extension off", () => {
    const source = "x\n\\includegraphics{tsn_layer}";
    const p = missingFileFix(err("Package pdftex.def Error: File `tsn_layer' not found: using draft setting."), source, files, "main.tex")!;
    expect(p.replacement).toEqual(["\\includegraphics{fig/tsn-layer}"]);
    expect(p.explanation).toContain("isn't in the project; the closest file is fig/tsn-layer.png");
  });

  it("finds an \\input file TeX names with an extension it added", () => {
    const source = "x\n\\input{taxonomy.tikz}";
    expect(missingFileFix(err("LaTeX Error: File `taxonomy.tikz' not found."), source, files, "main.tex")!.replacement).toEqual(["\\input{tikz/taxonomy.tikz}"]);
  });

  it("writes the path relative to the main file's folder", () => {
    const source = "x\n\\includegraphics{tsn-layer.png}";
    const p = missingFileFix({ ...err("File `tsn-layer.png' not found"), file: "paper/main.tex" }, source, ["paper/main.tex", "fig/tsn-layer.png"], "paper/main.tex")!;
    expect(p.replacement).toEqual(["\\includegraphics{../fig/tsn-layer.png}"]);
  });

  it("offers nothing when no project file fits, and leaves packages to the package rules", () => {
    expect(missingFileFix(err("File `nothing-like-it.png' not found"), "x\n\\includegraphics{nothing-like-it.png}", files, "main.tex")).toBeNull();
    expect(missingFile(err("LaTeX Error: File `tikzlibrarymagic.code.tex' not found."))).toBe("tikzlibrarymagic.code.tex");
    expect(missingFile(err("LaTeX Error: File `nosuch.sty' not found."))).toBeNull();
  });
});

describe("braceFix", () => {
  const err = (line: number, message: string) => ({ severity: "error" as const, file: "main.tex", line, message });

  it("closes a heading at the end of its line", () => {
    const src = "\\section{Intro}\n\\subsection{Online Optimization and Learning % note\n\\label{sec:online}";
    const p = braceFix(err(2, 'File ended while scanning use of \\subsection. (near "{Online")'), src)!;
    expect(p.replacement).toEqual(["\\subsection{Online Optimization and Learning} % note"]);
    expect(p.explanation).toContain("end of the file");
  });

  it("closes a file name at its first space", () => {
    const src = "  \\includegraphics[width=\\linewidth]{fig/tsn-layer.png\n  \\caption{x}";
    const p = braceFix(err(1, "Paragraph ended before \\includegraphics was complete."), src)!;
    expect(p.replacement).toEqual(["  \\includegraphics[width=\\linewidth]{fig/tsn-layer.png}"]);
  });

  it("leaves a balanced line and other commands to the model", () => {
    expect(braceFix(err(1, "File ended while scanning use of \\section."), "\\section{Intro}")).toBeNull();
    expect(braceFix(err(1, "File ended while scanning use of \\textbf."), "\\textbf{bold words")).toBeNull();
  });
});

describe("tikzLibraryFix", () => {
  const err = (message: string) => ({ severity: "error" as const, file: "new.tex", line: 8, message });
  const doc = "\\documentclass{acmart}\n\\usepackage{tikz}\n\\begin{document}\nx\n\\end{document}";

  it("knows which library an error needs", () => {
    expect(missingTikzLibrary(err("Package PGF Math Error: Unknown operator `o' or `of' (in '2cm of a').")) ).toBe("positioning");
    expect(missingTikzLibrary(err("Package pgfkeys Error: I do not know the key '/tikz/diamond' and I am going to ignore it. Perhaps you misspelled it."))).toBe("shapes.geometric");
    expect(missingTikzLibrary(err("Package pgf Error: Unknown arrow tip kind 'Stealth'."))).toBe("arrows.meta");
    expect(missingTikzLibrary(err("Package tikz Error: Unknown shape ``cylinder.'' Using ``rectangle'' instead."))).toBe("shapes.geometric");
    expect(missingTikzLibrary(err("Package pgfkeys Error: I do not know the key '/tikz/fit' with value '(a)(b)' and I am going to ignore it."))).toBe("fit");
    expect(missingTikzLibrary(err("Package pgfkeys Error: I do not know the key '/tikz/bluee' and I am going to ignore it."))).toBeNull();
  });

  it("loads it after TikZ", () => {
    const p = tikzLibraryFix(err("Package PGF Math Error: Unknown operator `o' or `of' (in '2cm of a')."), "new.tex", doc)!;
    expect(p).toMatchObject({ file: "new.tex", start: 3, end: 2, replacement: ["\\usetikzlibrary{positioning}"] });
    expect(applyProposal(p, "new.tex", { "new.tex": doc })!["new.tex"]).toBe("\\documentclass{acmart}\n\\usepackage{tikz}\n\\usetikzlibrary{positioning}\n\\begin{document}\nx\n\\end{document}");
  });

  it("goes after the libraries already loaded, and not again if one has it", () => {
    const withLibs = "\\documentclass{article}\n\\usepackage{tikz}\n\\usetikzlibrary{arrows.meta, calc}\n\\begin{document}\n\\end{document}";
    expect(tikzLibraryFix(err("Unknown operator `o' or `of'"), "main.tex", withLibs)).toMatchObject({ start: 4, end: 3 });
    expect(tikzLibraryFix(err("Unknown operator `o' or `of'"), "main.tex", withLibs.replace("calc", "calc,positioning"))).toBeNull();
  });
});

describe("text outside the document", () => {
  const MESSAGE = "Missing \\begin{document}.";
  const go = (source: string, line: number, file = "main.tex", others: Record<string, string> = {}) => {
    const texts = { "main.tex": source, ...others };
    const p = documentFix(err(MESSAGE, line, file), "main.tex", texts);
    return p && applyProposal(p, "main.tex", texts)!["main.tex"];
  };
  it("makes a document of a file with only text", () => {
    expect(go("This is new. We have developed this", 1)).toBe("\\documentclass{article}\n\\begin{document}\nThis is new. We have developed this\n\\end{document}\n");
    expect(go("\\usepackage{xcolor}\n\\chapter{A}\n\\includegraphics{x}\n\n", 2)).toBe("\\documentclass{report}\n\\usepackage{xcolor}\n\\usepackage{graphicx}\n\\begin{document}\n\\chapter{A}\n\\includegraphics{x}\n\\end{document}\n");
  });
  it("adds a \\begin{document} that's missing", () => {
    expect(go("\\documentclass{article}\n% \\begin{document}\nHello.\n\\end{document}", 3)).toBe("\\documentclass{article}\n% \\begin{document}\n\\begin{document}\nHello.\n\\end{document}\n".trimEnd());
  });
  it("moves text or an \\input out of the preamble", () => {
    expect(go("\\documentclass{article}\nOne\ntwo.\n\\title{T}\n\\begin{document}\nHi.\n\\end{document}", 2)).toBe("\\documentclass{article}\n\\title{T}\n\\begin{document}\nOne\ntwo.\nHi.\n\\end{document}");
    const main = "\\documentclass{article}\n\\input{part/a}\n\\begin{document}\n\\end{document}";
    expect(go(main, 1, "part/a.tex", { "part/a.tex": "Text." })).toBe("\\documentclass{article}\n\\begin{document}\n\\input{part/a}\n\\end{document}");
    expect(go(main, 1, "part/a.tex", { "part/a.tex": "x\\usepackage{tikz}" })).toBeNull();
  });
  it("puts back a lost backslash", () => {
    expect(go("\\documentclass{article}\nusepackage{tikz}\n\\begin{document}\n\\end{document}", 2)).toContain("\n\\usepackage{tikz}\n");
  });
  it("tells whole documents from parts", () => {
    expect(isWholeDocument(doc)).toBe(true);
    expect(isWholeDocument("% \\documentclass{article}\n\\begin{document}")).toBe(false);
  });
});
