// Completion data that depends on what the document loads: commands from its
// packages and class, and the options of TikZ and pgfplots.

/** [name, snippet, description]; ${} marks a tab stop, as in completion.ts. */
export type CommandEntry = [string, string, string?];

export const PACKAGE_COMMANDS: Record<string, CommandEntry[]> = {
  siunitx: [
    ["SI", "\\SI{${value}}{${unit}}", "value with unit"],
    ["si", "\\si{${unit}}", "unit"],
    ["qty", "\\qty{${value}}{${unit}}", "quantity"],
    ["unit", "\\unit{${}}", "unit"],
    ["num", "\\num{${}}", "number"],
    ["ang", "\\ang{${}}", "angle"],
    ["SIrange", "\\SIrange{${from}}{${to}}{${unit}}", "range with unit"],
    ["numrange", "\\numrange{${from}}{${to}}", "range of numbers"],
    ["sisetup", "\\sisetup{${}}", "siunitx options"],
  ],
  booktabs: [
    ["cmidrule", "\\cmidrule(${lr}){${2-3}}", "partial rule"],
    ["addlinespace", "\\addlinespace", "space between rows"],
  ],
  multirow: [["multirow", "\\multirow{${2}}{${*}}{${text}}", "cell over rows"]],
  makecell: [["makecell", "\\makecell{${}}", "cell with line breaks"]],
  array: [["arraybackslash", "\\arraybackslash"]],
  subcaption: [
    ["subcaption", "\\subcaption{${}}", "caption of a subfigure"],
    ["subcaptionbox", "\\subcaptionbox{${caption}}{${content}}"],
    ["subref", "\\subref{${}}", "reference a subfigure"],
  ],
  caption: [
    ["captionsetup", "\\captionsetup{${}}", "caption options"],
    ["captionof", "\\captionof{${figure}}{${caption}}", "caption outside a float"],
  ],
  float: [["restylefloat", "\\restylefloat{${figure}}"]],
  algpseudocode: [
    ["State", "\\State ${}", "step"],
    ["If", "\\If{${condition}}\n\t${}\n\\EndIf", "if block"],
    ["ElsIf", "\\ElsIf{${condition}}"],
    ["Else", "\\Else"],
    ["For", "\\For{${condition}}\n\t${}\n\\EndFor", "for loop"],
    ["ForAll", "\\ForAll{${condition}}\n\t${}\n\\EndFor", "for-all loop"],
    ["While", "\\While{${condition}}\n\t${}\n\\EndWhile", "while loop"],
    ["Repeat", "\\Repeat\n\t${}\n\\Until{${condition}}", "repeat loop"],
    ["Function", "\\Function{${Name}}{${args}}\n\t${}\n\\EndFunction", "function"],
    ["Procedure", "\\Procedure{${Name}}{${args}}\n\t${}\n\\EndProcedure", "procedure"],
    ["Return", "\\Return ${}", "return a value"],
    ["Require", "\\Require ${}", "input"],
    ["Ensure", "\\Ensure ${}", "output"],
    ["Call", "\\Call{${Name}}{${args}}", "call"],
    ["Comment", "\\Comment{${}}", "comment"],
  ],
  algorithmic: [
    ["STATE", "\\STATE ${}", "step"],
    ["IF", "\\IF{${condition}}\n\t${}\n\\ENDIF", "if block"],
    ["ELSE", "\\ELSE"],
    ["FOR", "\\FOR{${condition}}\n\t${}\n\\ENDFOR", "for loop"],
    ["WHILE", "\\WHILE{${condition}}\n\t${}\n\\ENDWHILE", "while loop"],
    ["REQUIRE", "\\REQUIRE ${}", "input"],
    ["ENSURE", "\\ENSURE ${}", "output"],
    ["RETURN", "\\RETURN ${}", "return a value"],
  ],
  algorithm2e: [
    ["KwIn", "\\KwIn{${}}", "input"],
    ["KwOut", "\\KwOut{${}}", "output"],
    ["KwData", "\\KwData{${}}"],
    ["KwResult", "\\KwResult{${}}"],
    ["eIf", "\\eIf{${condition}}{${then}}{${else}}", "if-else"],
    ["SetAlgoLined", "\\SetAlgoLined"],
    ["SetKwFunction", "\\SetKwFunction{${Fn}}{${name}}"],
  ],
  amsmath: [
    ["text", "\\text{${}}", "text in maths"],
    ["operatorname", "\\operatorname{${}}", "named operator"],
    ["DeclareMathOperator", "\\DeclareMathOperator{${\\op}}{${name}}"],
    ["tag", "\\tag{${}}", "equation tag"],
    ["intertext", "\\intertext{${}}", "text between aligned lines"],
    ["boxed", "\\boxed{${}}", "boxed formula"],
    ["dfrac", "\\dfrac{${a}}{${b}}", "display fraction"],
    ["tfrac", "\\tfrac{${a}}{${b}}", "text fraction"],
    ["binom", "\\binom{${n}}{${k}}", "binomial"],
    ["overset", "\\overset{${top}}{${base}}"],
    ["underset", "\\underset{${bottom}}{${base}}"],
    ["xrightarrow", "\\xrightarrow{${}}", "arrow with label"],
    ["numberwithin", "\\numberwithin{${equation}}{${section}}"],
  ],
  amssymb: [
    ["mathbb", "\\mathbb{${}}", "blackboard bold"],
    ["mathfrak", "\\mathfrak{${}}", "fraktur"],
    ["leqslant", "\\leqslant"],
    ["geqslant", "\\geqslant"],
    ["square", "\\square"],
    ["blacksquare", "\\blacksquare"],
  ],
  amsthm: [
    ["newtheorem", "\\newtheorem{${theorem}}{${Theorem}}", "theorem style"],
    ["theoremstyle", "\\theoremstyle{${definition}}"],
    ["qedhere", "\\qedhere"],
  ],
  mathtools: [
    ["coloneqq", "\\coloneqq", ":="],
    ["DeclarePairedDelimiter", "\\DeclarePairedDelimiter{${\\abs}}{${\\lvert}}{${\\rvert}}"],
    ["mathclap", "\\mathclap{${}}"],
  ],
  bm: [["bm", "\\bm{${}}", "bold maths"]],
  physics: [
    ["abs", "\\abs{${}}", "absolute value"],
    ["norm", "\\norm{${}}", "norm"],
    ["dv", "\\dv{${f}}{${x}}", "derivative"],
    ["pdv", "\\pdv{${f}}{${x}}", "partial derivative"],
    ["bra", "\\bra{${}}"],
    ["ket", "\\ket{${}}"],
    ["braket", "\\braket{${a}}{${b}}"],
    ["expval", "\\expval{${}}", "expectation value"],
  ],
  xcolor: [
    ["color", "\\color{${red}}", "change colour"],
    ["definecolor", "\\definecolor{${name}}{${HTML}}{${1F77B4}}", "new colour"],
  ],
  hyperref: [["hypersetup", "\\hypersetup{${colorlinks=true}}", "link options"]],
  cleveref: [["crefname", "\\crefname{${figure}}{${fig.}}{${figs.}}"]],
  graphicx: [
    ["includegraphics", "\\includegraphics[width=${\\linewidth}]{${}}", "picture"],
    ["rotatebox", "\\rotatebox{${90}}{${}}"],
    ["scalebox", "\\scalebox{${0.8}}{${}}"],
    ["resizebox", "\\resizebox{${\\linewidth}}{${!}}{${}}", "fit to a width"],
    ["graphicspath", "\\graphicspath{{${figures/}}}", "where pictures are"],
  ],
  geometry: [
    ["newgeometry", "\\newgeometry{${margin=1in}}"],
    ["restoregeometry", "\\restoregeometry"],
  ],
  enumitem: [["setlist", "\\setlist{${nosep}}", "list options"]],
  fancyhdr: [
    ["fancyhf", "\\fancyhf{${}}", "clear header and footer"],
    ["fancyhead", "\\fancyhead[${R}]{${}}", "header"],
    ["fancyfoot", "\\fancyfoot[${C}]{${\\thepage}}", "footer"],
  ],
  titlesec: [
    ["titleformat", "\\titleformat{${\\section}}{${\\large\\bfseries}}{${\\thesection}}{${1em}}{${}}"],
    ["titlespacing", "\\titlespacing*{${\\section}}{${0pt}}{${12pt}}{${6pt}}"],
  ],
  setspace: [
    ["onehalfspacing", "\\onehalfspacing"],
    ["doublespacing", "\\doublespacing"],
    ["singlespacing", "\\singlespacing"],
    ["setstretch", "\\setstretch{${1.2}}"],
  ],
  listings: [
    ["lstset", "\\lstset{${language=Python}}", "code style"],
    ["lstinputlisting", "\\lstinputlisting[language=${Python}]{${}}", "code from a file"],
  ],
  minted: [
    ["mintinline", "\\mintinline{${python}}{${}}", "inline code"],
    ["inputminted", "\\inputminted{${python}}{${}}", "code from a file"],
  ],
  todonotes: [
    ["missingfigure", "\\missingfigure{${}}", "placeholder figure"],
    ["listoftodos", "\\listoftodos"],
  ],
  glossaries: [
    ["gls", "\\gls{${}}", "glossary term"],
    ["Gls", "\\Gls{${}}"],
    ["glspl", "\\glspl{${}}", "plural term"],
    ["newacronym", "\\newacronym{${key}}{${ABC}}{${long form}}", "acronym"],
    ["newglossaryentry", "\\newglossaryentry{${key}}{name={${}}, description={${}}}"],
    ["makeglossaries", "\\makeglossaries"],
    ["printglossaries", "\\printglossaries"],
  ],
  acronym: [
    ["ac", "\\ac{${}}", "acronym"],
    ["acf", "\\acf{${}}", "acronym, long form"],
    ["acs", "\\acs{${}}", "acronym, short form"],
    ["acp", "\\acp{${}}", "acronym, plural"],
  ],
  tikz: [
    ["usetikzlibrary", "\\usetikzlibrary{${}}", "load a TikZ library"],
    ["tikzset", "\\tikzset{${}}", "TikZ styles"],
    ["tikz", "\\tikz ${}", "inline TikZ"],
    ["path", "\\path ${(0,0)} -- ${(1,1)};", "TikZ path"],
    ["coordinate", "\\coordinate (${name}) at (${0,0});", "TikZ coordinate"],
    ["filldraw", "\\filldraw[${fill=gray!20}] ${(0,0)} circle (${1pt});"],
    ["foreach", "\\foreach \\${x} in {${1,2,3}} {${}}", "loop"],
  ],
  pgfplots: [
    ["addplot", "\\addplot[${}] coordinates {${(0,0) (1,1)}};", "plot data"],
    ["addplot table", "\\addplot table[x=${x}, y=${y}] {${data.csv}};", "plot a table"],
    ["addlegendentry", "\\addlegendentry{${}}", "legend entry"],
    ["legend", "\\legend{${}}", "legend"],
    ["pgfplotsset", "\\pgfplotsset{${compat=1.18}}", "pgfplots options"],
  ],
  tcolorbox: [["tcbset", "\\tcbset{${}}", "tcolorbox options"]],
  lipsum: [["lipsum", "\\lipsum[${1}]", "dummy text"]],
  acmart: [
    ["Description", "\\Description{${}}", "figure description for screen readers"],
    ["keywords", "\\keywords{${}}"],
    ["ccsdesc", "\\ccsdesc[${500}]{${}}", "ACM classification"],
    ["affiliation", "\\affiliation{\n\t\\institution{${}}\n\t\\country{${}}\n}", "author's affiliation"],
    ["institution", "\\institution{${}}"],
    ["country", "\\country{${}}"],
    ["email", "\\email{${}}"],
    ["orcid", "\\orcid{${}}"],
    ["settopmatter", "\\settopmatter{${printacmref=false}}"],
  ],
  IEEEtran: [
    ["IEEEauthorblockN", "\\IEEEauthorblockN{${}}", "author name"],
    ["IEEEauthorblockA", "\\IEEEauthorblockA{${}}", "author affiliation"],
    ["IEEEPARstart", "\\IEEEPARstart{${F}}{${irst}}", "drop cap"],
    ["IEEEoverridecommandlockouts", "\\IEEEoverridecommandlockouts"],
  ],
};

export const PACKAGE_ENVIRONMENTS: Record<string, string[]> = {
  acmart: ["CCSXML", "teaserfigure", "acks"],
  IEEEtran: ["IEEEkeywords", "IEEEbiography"],
  tcolorbox: ["tcolorbox"],
  algorithm2e: ["algorithm2e"],
  pgfplots: ["axis", "semilogyaxis", "loglogaxis", "groupplot"],
  subcaption: ["subfigure", "subtable"],
  multicol: ["multicols", "multicols*"],
};

/** Packages that a package or class loads for you. */
const LOADS: Record<string, string[]> = {
  acmart: ["amsmath", "amssymb", "amsthm", "graphicx", "xcolor", "hyperref", "booktabs", "caption"],
  beamer: ["xcolor", "hyperref", "graphicx", "amssymb"],
  pgfplots: ["tikz"],
  circuitikz: ["tikz"],
  tcolorbox: ["tikz"],
  mathtools: ["amsmath"],
  physics: ["amsmath"],
  amsthm: [],
  algorithm2e: [],
};

const stripComments = (text: string) => text.replace(/(^|[^\\])%.*$/gm, "$1");

/** Packages and classes a source loads, with the ones they load in turn. */
export function loadedPackages(sources: string[]): Set<string> {
  const out = new Set<string>();
  for (const source of sources) {
    for (const m of stripComments(source).matchAll(/\\(?:usepackage|RequirePackage|documentclass)\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/g)) {
      for (const name of m[1].split(",")) if (name.trim()) out.add(name.trim());
    }
  }
  for (const name of [...out]) for (const more of LOADS[name] ?? []) out.add(more);
  return out;
}

/** TikZ libraries the sources load. */
export function loadedTikzLibraries(sources: string[]): Set<string> {
  const out = new Set<string>();
  for (const source of sources) {
    for (const m of stripComments(source).matchAll(/\\use(?:tikz|pgf)library\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/g)) {
      for (const name of m[1].split(",")) if (name.trim()) out.add(name.trim());
    }
  }
  return out;
}

/**
 * Where to load a TikZ library in this source: the line after its last \usetikzlibrary,
 * else after the line loading TikZ. Returns an offset to insert at, or null without
 * TikZ or a preamble.
 */
export function libraryInsertion(source: string): number | null {
  const lines = source.split("\n");
  const begin = lines.findIndex((l) => /^\s*\\begin\s*\{document\}/.test(l));
  if (begin < 0) return null;
  const code = (i: number) => lines[i].replace(/(^|[^\\])%.*$/, "$1");
  let after = -1;
  for (let i = begin - 1; i >= 0 && after < 0; i--) if (/\\usetikzlibrary/.test(code(i))) after = i;
  for (let i = begin - 1; i >= 0 && after < 0; i--) if (/\\usepackage\s*(\[[^\]]*\])?\s*\{[^}]*\b(tikz|pgfplots|circuitikz)\b/.test(code(i))) after = i;
  if (after < 0) return null;
  return lines.slice(0, after + 1).join("\n").length + 1;
}

/** [option, snippet, description, library it needs]. */
export type OptionEntry = [string, string, string?, string?];

export const TIKZ_OPTIONS: OptionEntry[] = [
  ["draw", "draw", "outline"],
  ["fill", "fill=${gray!20}", "fill colour"],
  ["color", "color=${blue}", "line and text colour"],
  ["text", "text=${black}", "text colour"],
  ["thin", "thin"],
  ["thick", "thick"],
  ["very thick", "very thick"],
  ["ultra thick", "ultra thick"],
  ["line width", "line width=${1pt}"],
  ["dashed", "dashed"],
  ["dotted", "dotted"],
  ["densely dotted", "densely dotted"],
  ["->", "->", "arrow at the end"],
  ["<-", "<-", "arrow at the start"],
  ["<->", "<->", "arrows at both ends"],
  ["-Stealth", "-Stealth", "sharp arrow", "arrows.meta"],
  ["-Latex", "-Latex", "filled arrow", "arrows.meta"],
  [">=Stealth", ">=Stealth", "default arrow tip", "arrows.meta"],
  ["rounded corners", "rounded corners=${3pt}"],
  ["opacity", "opacity=${0.5}"],
  ["fill opacity", "fill opacity=${0.5}"],
  ["circle", "circle", "round node"],
  ["rectangle", "rectangle", "box node"],
  ["ellipse", "ellipse"],
  ["diamond", "diamond", "decision node", "shapes.geometric"],
  ["cylinder", "cylinder", "database node", "shapes.geometric"],
  ["trapezium", "trapezium", "", "shapes.geometric"],
  ["regular polygon", "regular polygon, regular polygon sides=${6}", "", "shapes.geometric"],
  ["star", "star", "", "shapes.geometric"],
  ["rounded rectangle", "rounded rectangle", "", "shapes.misc"],
  ["rectangle split", "rectangle split, rectangle split parts=${2}", "", "shapes.multipart"],
  ["cloud", "cloud", "", "shapes.symbols"],
  ["minimum width", "minimum width=${2cm}"],
  ["minimum height", "minimum height=${1cm}"],
  ["minimum size", "minimum size=${1cm}"],
  ["inner sep", "inner sep=${2pt}"],
  ["outer sep", "outer sep=${0pt}"],
  ["text width", "text width=${3cm}"],
  ["align", "align=${center}"],
  ["font", "font=${\\small}"],
  ["anchor", "anchor=${north}"],
  ["right=of", "right=${1cm} of ${a}", "place to the right of a node", "positioning"],
  ["left=of", "left=${1cm} of ${a}", "place to the left of a node", "positioning"],
  ["above=of", "above=${1cm} of ${a}", "place above a node", "positioning"],
  ["below=of", "below=${1cm} of ${a}", "place below a node", "positioning"],
  ["above right=of", "above right=${1cm} of ${a}", "", "positioning"],
  ["below right=of", "below right=${1cm} of ${a}", "", "positioning"],
  ["node distance", "node distance=${1.5cm}", "space between placed nodes", "positioning"],
  ["on grid", "on grid", "", "positioning"],
  ["above", "above", "label position"],
  ["below", "below", "label position"],
  ["left", "left"],
  ["right", "right"],
  ["midway", "midway"],
  ["near start", "near start"],
  ["near end", "near end"],
  ["pos", "pos=${0.5}"],
  ["sloped", "sloped"],
  ["bend left", "bend left=${30}"],
  ["bend right", "bend right=${30}"],
  ["loop above", "loop above"],
  ["in", "in=${90}"],
  ["out", "out=${0}"],
  ["looseness", "looseness=${1}"],
  ["label", "label=${above}:${text}", "label next to a node"],
  ["scale", "scale=${1}"],
  ["rotate", "rotate=${45}"],
  ["xshift", "xshift=${1cm}"],
  ["yshift", "yshift=${1cm}"],
  ["shift", "shift={(${1},${0})}"],
  ["every node/.style", "every node/.style={${}}", "style for all nodes"],
  ["fit", "fit=${(a) (b)}", "box around nodes", "fit"],
  ["decorate", "decorate, decoration={${brace}}", "brace or other decoration", "decorations.pathreplacing"],
  ["pattern", "pattern=${north east lines}", "", "patterns"],
  ["drop shadow", "drop shadow", "", "shadows"],
  ["matrix of nodes", "matrix of nodes", "", "matrix"],
  ["row sep", "row sep=${1em}"],
  ["column sep", "column sep=${1em}"],
];

export const AXIS_OPTIONS: OptionEntry[] = [
  ["xlabel", "xlabel={${}}", "x-axis label"],
  ["ylabel", "ylabel={${}}", "y-axis label"],
  ["title", "title={${}}", "chart title"],
  ["width", "width=${\\linewidth}"],
  ["height", "height=${5cm}"],
  ["xmin", "xmin=${0}"],
  ["xmax", "xmax=${10}"],
  ["ymin", "ymin=${0}"],
  ["ymax", "ymax=${10}"],
  ["grid", "grid=${major}"],
  ["legend pos", "legend pos=${north west}"],
  ["legend style", "legend style={${font=\\small}}"],
  ["ybar", "ybar", "bar chart"],
  ["xbar", "xbar", "horizontal bars"],
  ["bar width", "bar width=${8pt}"],
  ["symbolic x coords", "symbolic x coords={${A,B,C}}", "named categories"],
  ["xtick", "xtick=${data}"],
  ["xticklabels", "xticklabels={${}}"],
  ["nodes near coords", "nodes near coords", "values on bars"],
  ["enlarge x limits", "enlarge x limits=${0.15}"],
  ["ymode=log", "ymode=log", "logarithmic y"],
  ["mark", "mark=${*}", "point marker"],
  ["only marks", "only marks", "scatter plot"],
  ["smooth", "smooth"],
  ["color", "color=${blue}"],
  ["domain", "domain=${0:10}", "range of x"],
  ["samples", "samples=${100}"],
  ["error bars/.cd", "error bars/.cd, y dir=both, y explicit", "error bars"],
];
