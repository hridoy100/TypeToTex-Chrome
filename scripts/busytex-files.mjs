// The BusyTeX files the extension ships: the engine, its worker glue, and the
// TeX package sets listed in src/lib/browser/tex/protocol.ts (PACKAGES).
export const RELEASE = "build_wasm_4499aa69fd3cf77ad86a47287d9a5193cf5ad993_7936974349_1";

const PACKAGES = [
  "texlive-basic",
  "ubuntu-texlive-latex-base",
  "ubuntu-texlive-latex-recommended",
  "ubuntu-texlive-fonts-recommended",
  "ubuntu-texlive-science",
];

export const FILES = [
  "busytex.js",
  "busytex.wasm",
  "busytex_pipeline.js",
  ...PACKAGES.flatMap((p) => [`${p}.js`, `${p}.data`]),
];

/**
 * TeX packages that BusyTeX's package sets leave out, taken from their own
 * releases (TDS archives) and packed into one file the worker unpacks.
 * PGF/TikZ is needed by beamer and by most documents with drawings.
 */
export const EXTRAS = [
  { name: "pgf_3.1.10.tds.zip", url: "https://github.com/pgf-tikz/pgf/releases/download/3.1.10/pgf_3.1.10.tds.zip" },
];

/** The packed extras, served next to the engine. */
export const EXTRA_PACK = "texmf-extra.pack";
