import { describe, expect, it } from "vitest";
import type { Diagnostic } from "../api";
import { addPackage, applyProposal, excerpt, judge, lineShift, loadedPackages, missingPackage, parseReply, proposalFromReply, ruleFix } from "./fix";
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
    expect(parseReply("no code here")).toBeNull();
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

  it("adds a line between others", () => {
    const p = proposalFromReply(reply("b\n\\frac{1}{2\n}\nc"), "main.tex", ex)!;
    expect(p).toMatchObject({ start: 4, end: 3, original: [], replacement: ["}"] });
    expect(applyProposal(p, "main.tex", { "main.tex": source })?.["main.tex"]).toBe("a\nb\n\\frac{1}{2\n}\nc\nd");
  });

  it("rejects replies that change nothing, rewrite everything or add a preamble", () => {
    expect(proposalFromReply(reply(source), "main.tex", ex)).toBeNull();
    expect(proposalFromReply(reply("completely\nunrelated\ntext here"), "main.tex", ex)).toBeNull();
    expect(proposalFromReply(reply("\\documentclass{article}\n\\begin{document}\n\\frac{1}{2}"), "main.tex", ex)).toBeNull();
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
