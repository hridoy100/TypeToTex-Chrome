// Starter projects. Each template is a handful of files written into a new folder.
// (Ported from the desktop app's src-tauri/src/templates.rs.)
import type { TemplateInfo } from "../api";

const BLANK = "\\documentclass{article}\n\n\\begin{document}\n\nStart writing here.\n\n\\end{document}\n";

const ARTICLE = "\\documentclass[11pt]{article}\n\\usepackage[T1]{fontenc}\n\\usepackage{lmodern}\n\\usepackage{amsmath, amssymb}\n\\usepackage{graphicx}\n\\usepackage[margin=1in]{geometry}\n\\usepackage[hidelinks]{hyperref}\n\n\\title{Your Title}\n\\author{Your Name}\n\\date{\\today}\n\n\\begin{document}\n\\maketitle\n\n\\begin{abstract}\nA short summary of the paper.\n\\end{abstract}\n\n\\section{Introduction}\\label{sec:intro}\nWrite your introduction here. Cite sources like this~\\cite{lamport1994}.\n\n\\section{Results}\nAn equation for reference:\n\\begin{equation}\n  E = mc^2 \\label{eq:energy}\n\\end{equation}\nEquation~\\eqref{eq:energy} is famous. Section~\\ref{sec:intro} came first.\n\n\\bibliographystyle{plain}\n\\bibliography{references}\n\n\\end{document}\n";

const REFERENCES = "@book{lamport1994,\n  author    = {Leslie Lamport},\n  title     = {{LaTeX}: A Document Preparation System},\n  edition   = {2},\n  publisher = {Addison-Wesley},\n  year      = {1994}\n}\n";

const THESIS = "\\documentclass[12pt,oneside]{report}\n\\usepackage[T1]{fontenc}\n\\usepackage{lmodern}\n\\usepackage{amsmath, amssymb}\n\\usepackage{graphicx}\n\\usepackage[margin=1in]{geometry}\n\\usepackage{setspace}\n\\usepackage[hidelinks]{hyperref}\n\n\\onehalfspacing\n\n\\title{Thesis Title}\n\\author{Your Name}\n\\date{\\today}\n\n\\begin{document}\n\n\\begin{titlepage}\n  \\centering\n  \\vspace*{3cm}\n  {\\LARGE\\bfseries Thesis Title\\par}\n  \\vspace{1.5cm}\n  {\\large Your Name\\par}\n  \\vfill\n  A thesis submitted for the degree of\\par\n  Doctor of Philosophy\\par\n  \\vspace{1cm}\n  University Name\\par\n  \\today\n\\end{titlepage}\n\n\\begin{abstract}\nSummarise the thesis in one page.\n\\end{abstract}\n\n\\tableofcontents\n\n\\include{chapters/introduction}\n\\include{chapters/background}\n\n\\bibliographystyle{plain}\n\\bibliography{references}\n\n\\end{document}\n";

const THESIS_INTRO = "\\chapter{Introduction}\\label{ch:intro}\n\nState the problem, why it matters, and what this thesis contributes.\n\n\\section{Contributions}\n\\begin{itemize}\n  \\item First contribution.\n  \\item Second contribution.\n\\end{itemize}\n";

const THESIS_BACKGROUND = "\\chapter{Background}\\label{ch:background}\n\nReview the work this thesis builds on~\\cite{lamport1994}. Chapter~\\ref{ch:intro}\nintroduced the problem.\n";

const BEAMER = "\\documentclass{beamer}\n\\usetheme{default}\n\\usepackage{amsmath}\n\n\\title{Talk Title}\n\\author{Your Name}\n\\date{\\today}\n\n\\begin{document}\n\n\\begin{frame}\n  \\titlepage\n\\end{frame}\n\n\\begin{frame}{Outline}\n  \\tableofcontents\n\\end{frame}\n\n\\section{Motivation}\n\\begin{frame}{Why this matters}\n  \\begin{itemize}\n    \\item<1-> First point\n    \\item<2-> Second point\n  \\end{itemize}\n\\end{frame}\n\n\\section{Results}\n\\begin{frame}{A key equation}\n  \\[\n    \\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}\n  \\]\n\\end{frame}\n\n\\end{document}\n";

interface Template { info: TemplateInfo; files: Array<[string, string]> }

const TEMPLATES: Template[] = [
  { info: { id: "blank", name: "Blank", description: "A single empty document" }, files: [["main.tex", BLANK]] },
  {
    info: { id: "article", name: "Article", description: "Paper with abstract, sections, equations and a bibliography" },
    files: [["main.tex", ARTICLE], ["references.bib", REFERENCES], ["figures/.keep", ""]],
  },
  {
    info: { id: "thesis", name: "Thesis", description: "Report with title page, contents and one file per chapter" },
    files: [
      ["main.tex", THESIS],
      ["chapters/introduction.tex", THESIS_INTRO],
      ["chapters/background.tex", THESIS_BACKGROUND],
      ["references.bib", REFERENCES],
      ["figures/.keep", ""],
    ],
  },
  { info: { id: "slides", name: "Slides", description: "Beamer presentation with sections and overlays" }, files: [["main.tex", BEAMER]] },
];

export function listTemplates(): TemplateInfo[] {
  return TEMPLATES.map((t) => t.info);
}

/** The files of a template, as [relative path, contents]. Throws for an unknown id. */
export function templateFiles(id: string): Array<[string, string]> {
  const t = TEMPLATES.find((t) => t.info.id === id);
  if (!t) throw `No template called "${id}"`;
  return t.files;
}

/** A folder name that is safe to create, or an error message. */
export function checkProjectName(name: string): string | null {
  const n = name.trim();
  if (!n || /[\\/]/.test(n) || n === "." || n === "..") return `"${n}" can't be used as a folder name`;
  return null;
}
