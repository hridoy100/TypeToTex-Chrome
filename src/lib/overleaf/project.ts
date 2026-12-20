// Works out how to build a project downloaded from Overleaf. The .zip has no
// project settings, so the main file and engine are guessed from the sources;
// the person can change either, and the choice is remembered per project.
import type { Engine } from "../api";
import { engineFromMagicComment } from "../browser/compiler";

/** Source text with comments removed (a % not escaped as \%). */
function uncommented(source: string): string {
  return source.replace(/(^|[^\\])%.*$/gm, "$1");
}

/** .tex files that start a document, best guess first. */
export function mainCandidates(texFiles: Map<string, string>): string[] {
  const docs = [...texFiles].filter(([, src]) => /\\documentclass\b/.test(uncommented(src))).map(([path]) => path);
  const score = (path: string) => {
    const depth = path.split("/").length - 1;
    const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
    // Overleaf's own default is main.tex; then files at the top, then shorter names.
    return (name === "main.tex" ? 0 : 1) * 1000 + depth * 100 + path.length;
  };
  return docs.sort((a, b) => score(a) - score(b) || a.localeCompare(b));
}

/** The engine a document asks for, or the one its packages need. */
export function guessEngine(mainSource: string): Engine {
  const magic = engineFromMagicComment(mainSource);
  if (magic) return magic;
  // These packages only work with XeLaTeX or LuaLaTeX.
  if (/\\usepackage(\[[^\]]*\])?\{[^}]*\b(fontspec|unicode-math|polyglossia|xeCJK|xltxtra)\b/.test(uncommented(mainSource))) return "xelatex";
  return "pdflatex";
}
