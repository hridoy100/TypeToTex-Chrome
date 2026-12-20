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

/** TeX Live 2023's frozen package archive: the same TeX Live as the engine. */
const TL2023 = "https://ftp.math.utah.edu/pub/tex/historic/systems/texlive/2023/tlnet-final/archive";
const tl = (pkg, maps = []) => ({ name: `${pkg}.tar.xz`, url: `${TL2023}/${pkg}.tar.xz`, maps });

/**
 * TeX packages that BusyTeX's package sets leave out, packed into one file the
 * worker unpacks (only their tex/ and fonts/ folders). `maps` are font map
 * files to add to pdfTeX's map, as TeX Live's updmap would.
 */
export const EXTRAS = [
  // PGF/TikZ: beamer and most documents with drawings.
  { name: "pgf_3.1.10.tds.zip", url: "https://github.com/pgf-tikz/pgf/releases/download/3.1.10/pgf_3.1.10.tds.zip", maps: [] },
  // acmart (ACM's template) and what it loads.
  tl("acmart"),
  tl("comment"),
  tl("draftwatermark"),
  tl("environ"),
  tl("trimspaces"),
  tl("framed"),
  tl("hyperxmp"),
  tl("ifmtarg"),
  tl("ncctools"),
  tl("pbalance"),
  tl("preprint"),
  tl("totpages"),
  tl("xstring"),
  tl("zref"),
  // Fonts acmart uses: Linux Libertine, newtx maths, Inconsolata.
  tl("libertine", ["libertine.map"]),
  tl("fontaxes"),
  tl("mweights"),
  tl("newtx", ["newtx.map"]),
  tl("kastrup"),
  tl("inconsolata", ["zi4.map"]),
  tl("upquote"),
];

/** Inside the pack: the extras' font maps, joined; the worker adds them to pdfTeX's map. */
export const EXTRA_MAP = "fonts/map/typetotex/extra.map";

/** The packed extras, served next to the engine. */
export const EXTRA_PACK = "texmf-extra.pack";
