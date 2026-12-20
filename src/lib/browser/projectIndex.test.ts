import { describe, expect, it } from "vitest";
import { bibEntries, buildIndex, definitions, labels } from "./projectIndex";
import { checkProjectName, listTemplates, templateFiles } from "./templates";

describe("project index", () => {
  it("finds labels and skips comments", () => {
    const text = "\\section{A}\\label{sec:a}\n% \\label{old}\nSee \\label{eq:1} and \\label{eq:2}.\n50\\% \\label{pct}";
    expect(labels(text, "main.tex").map((l) => [l.key, l.line])).toEqual([["sec:a", 1], ["eq:1", 3], ["eq:2", 3], ["pct", 4]]);
  });

  it("finds user commands and environments", () => {
    const text = String.raw`\newcommand{\R}{\mathbb{R}}
\newcommand\vect[1]{\mathbf{#1}} % vector
\renewcommand*{\abs}[1]{|#1|}
\DeclareMathOperator{\argmax}{arg\,max}
\def\pair#1#2{(#1,#2)}
% \newcommand{\gone}{x}
\newenvironment{note}{\itshape}{}
\newtheorem{conjecture}{Conjecture}`;
    const [m, e] = definitions(text, "macros.tex");
    expect(m.map((x) => [x.name, x.args])).toEqual([["R", 0], ["vect", 1], ["abs", 1], ["argmax", 0], ["pair", 2]]);
    expect(e).toEqual(["note", "conjecture"]);
  });

  it("reads BibTeX keys and titles", () => {
    const bib = String.raw`@comment{ignore me}
@book{knuth1984,
  author = {Donald Knuth},
  title = {The {\TeX}book},
  year = 1984
}
@Article{ lamport94 ,
  Title = "LaTeX: A Document
           Preparation System",
}
@misc{notitle, year={2020}}
`;
    const c = bibEntries(bib);
    expect(c).toHaveLength(3);
    expect(c[0]).toEqual({ key: "knuth1984", title: "The \\TeXbook" });
    expect(c[1]).toEqual({ key: "lamport94", title: "LaTeX: A Document Preparation System" });
    expect(c[2].title).toBeNull();
  });

  it("sorts and de-duplicates macros and environments", () => {
    const idx = buildIndex([
      { path: "a.tex", text: "\\newcommand{\\zz}{}\\newcommand{\\aa}{}\\newenvironment{x}{}{}" },
      { path: "b.tex", text: "\\newcommand{\\aa}{}\\newenvironment{x}{}{}" },
      { path: "r.bib", text: "@book{k, title={T}}" },
    ]);
    expect(idx.macros.map((m) => m.name)).toEqual(["aa", "zz"]);
    expect(idx.environments).toEqual(["x"]);
    expect(idx.citations).toEqual([{ key: "k", title: "T" }]);
  });
});

describe("templates", () => {
  it("lists four templates, each with a main.tex", () => {
    expect(listTemplates().map((t) => t.id)).toEqual(["blank", "article", "thesis", "slides"]);
    for (const t of listTemplates()) expect(templateFiles(t.id).some(([p]) => p === "main.tex")).toBe(true);
  });

  it("refuses bad folder names", () => {
    for (const bad of ["", " ", ".", "..", "a/b", "a\\b"]) expect(checkProjectName(bad)).not.toBeNull();
    expect(checkProjectName("My paper")).toBeNull();
  });
});
