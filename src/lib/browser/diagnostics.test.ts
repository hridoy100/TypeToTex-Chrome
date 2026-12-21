import { describe, expect, it } from "vitest";
import { hints, locate, localize, parseLog } from "./diagnostics";

const LOG = String.raw`This is pdfTeX, Version 3.141592653
(./main.tex
LaTeX2e <2023-11-01>
(/usr/share/texlive/texmf-dist/tex/latex/base/article.cls
Document Class: article 2023/05/17 v1.4n Standard LaTeX document class
)
(./chapters/intro.tex
./chapters/intro.tex:3: Undefined control sequence.
l.3 Hello \foo
              world
)
LaTeX Warning: Reference ` + "`sec:missing'" + String.raw` on page 1 undefined on input line 9.

Overfull \hbox (15.2pt too wide) in paragraph at lines 11--12
Package hyperref Warning: Token not allowed in a PDF string (Unicode):
(hyperref)                removing ` + "`math shift'" + String.raw` on input line 14.

./main.tex:20: LaTeX Error: Environment itemze undefined.
l.20 \begin{itemze}
! Emergency stop.
`;

describe("parseLog", () => {
  const d = parseLog(LOG);

  it("finds errors with file and line", () => {
    const errors = d.filter((x) => x.severity === "error");
    expect(errors[0]).toMatchObject({ file: "chapters/intro.tex", line: 3, message: 'Undefined control sequence. (near "Hello \\foo")' });
    expect(errors[1]).toMatchObject({ file: "main.tex", message: 'Environment itemze undefined. (near "\\begin{itemze}")' });
    expect(errors.some((e) => e.message === "Emergency stop.")).toBe(true);
  });

  it("attributes warnings to the open file", () => {
    const w = d.find((x) => x.message.startsWith("Reference"))!;
    expect(w).toEqual({ severity: "warning", file: "main.tex", line: 9, message: "Reference `sec:missing' on page 1 undefined" });
  });

  it("joins wrapped package warnings", () => {
    const w = d.find((x) => x.message.startsWith("Token"))!;
    expect(w.message).toBe("Token not allowed in a PDF string (Unicode): removing `math shift'");
    expect(w.line).toBe(14);
  });

  it("reports bad boxes as info", () => {
    const b = d.find((x) => x.message.startsWith("Overfull"))!;
    expect(b).toMatchObject({ severity: "info", line: 11, file: "main.tex" });
  });

  it("puts errors first", () => {
    expect(d[0].severity).toBe("error");
    expect(d[d.length - 1].severity).toBe("info");
  });

  it("finds nothing in a clean log", () => {
    expect(parseLog("(./main.tex [1] )\nOutput written on main.pdf (1 page).")).toEqual([]);
  });
});

describe("localize", () => {
  it("makes engine paths project-relative and drops outside files", () => {
    const known = new Set(["main.tex", "chapters/intro.tex"]);
    const out = localize(
      [
        { severity: "error", file: "/home/web_user/project_dir/./chapters/intro.tex", line: 1, message: "a" },
        { severity: "error", file: "chapters/intro", line: 1, message: "b" },
        { severity: "error", file: "/texlive/texmf-dist/tex/latex/base/article.cls", line: 1, message: "c" },
      ],
      "/home/web_user/project_dir",
      known,
    );
    expect(out.map((x) => x.file)).toEqual(["chapters/intro.tex", "chapters/intro.tex", null]);
  });
});

describe("engine errors", () => {
  const log = "Output stuff\n\n!pdfTeX error: /bin/busytex (file ecbx1095): Font ecbx1095 at 600 not found\n ==> Fatal error occurred, no output PDF file produced!\n";
  it("reads pdfTeX's own error lines", () => {
    expect(parseLog(log)).toEqual([{ severity: "error", file: null, line: null, message: "Font ecbx1095 at 600 not found" }]);
  });
  it("suggests lmodern for missing T1 fonts", () => {
    expect(hints(parseLog(log))[0].message).toContain("\\usepackage{lmodern}");
    expect(hints(parseLog("(./main.tex [1] )"))).toEqual([]);
  });
});

describe("errors without a line", () => {
  // As BusyTeX's pdfTeX writes it for "Text with \textbf{bold." and no closing brace.
  const log = String.raw`(./main.tex
Runaway argument?
{bold. \par \section {Results \par More text. \par \end {document}
! File ended while scanning use of \textbf .
<inserted text> 
                \par 
<*> main.tex
`;
  const source = ["\\documentclass{article}", "\\begin{document}", "", "Text with \\textbf{bold.", "", "\\section{Results}", "\\end{document}"].join("\n");

  it("keeps where the runaway argument starts", () => {
    const [d] = parseLog(log);
    expect(d.message).toBe('File ended while scanning use of \\textbf . (near "{bold.")');
    expect(d.line).toBeNull();
  });

  it("finds that place in the sources", () => {
    const [d] = locate(parseLog(log), { "other.tex": "\\textbf{x}", "main.tex": source });
    expect(d).toMatchObject({ file: "main.tex", line: 4 });
  });

  it("finds a later argument that ran away", () => {
    const d = { severity: "error" as const, file: null, line: null, message: 'File ended while scanning use of \\frac . (near "{2$ in all cases.")' };
    expect(locate([d], { "main.tex": "a\nThe ratio is $\\frac{1}{2$ in all cases.\nb" })[0]).toMatchObject({ file: "main.tex", line: 2 });
  });

  it("leaves errors it can't place alone", () => {
    const d = { severity: "error" as const, file: null, line: null, message: "Emergency stop." };
    expect(locate([d], { "main.tex": source })).toEqual([d]);
  });
});
