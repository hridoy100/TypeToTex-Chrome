// A quick scan of the project for \label keys, bibliography entries, and the
// user's own commands and environments, used by autocomplete.
import type { ProjectIndex } from "../api";
import { loadedPackages } from "../editor/packageCompletion";

type Label = ProjectIndex["labels"][number];
type Citation = ProjectIndex["citations"][number];
type Macro = ProjectIndex["macros"][number];

/** Build the index from the project's .tex and .bib files (path → text). */
export function buildIndex(files: Array<{ path: string; text: string }>): ProjectIndex {
  const index: ProjectIndex = { labels: [], citations: [], macros: [], environments: [], packages: [] };
  for (const { path, text } of files) {
    if (path.endsWith(".bib")) {
      index.citations.push(...bibEntries(text));
    } else {
      index.labels.push(...labels(text, path));
      const [macros, envs] = definitions(text, path);
      index.macros.push(...macros);
      index.environments.push(...envs);
    }
  }
  index.packages = [...loadedPackages(files.filter((f) => !f.path.endsWith(".bib")).map((f) => f.text))];
  index.macros.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  index.macros = index.macros.filter((m, i, all) => i === 0 || all[i - 1].name !== m.name);
  index.environments = [...new Set(index.environments)].sort();
  return index;
}

/** Cut a line at the first unescaped %. */
function stripComment(line: string): string {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "%" && (i === 0 || line[i - 1] !== "\\")) return line.slice(0, i);
  }
  return line;
}

export function labels(text: string, file: string): Label[] {
  const out: Label[] = [];
  text.split(/\r?\n/).forEach((raw, n) => {
    let rest = stripComment(raw);
    for (;;) {
      const i = rest.indexOf("\\label{");
      if (i < 0) break;
      const after = rest.slice(i + 7);
      const end = after.indexOf("}");
      if (end < 0) break;
      const key = after.slice(0, end).trim();
      if (key) out.push({ key, file, line: n + 1 });
      rest = after.slice(end);
    }
  });
  return out;
}

const isAlpha = (s: string) => /^[A-Za-z]+$/.test(s);

/** Commands and environments defined in a file. */
export function definitions(text: string, file: string): [Macro[], string[]] {
  const macros: Macro[] = [];
  const envs: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const code = stripComment(raw);
    for (const cmd of ["\\newcommand", "\\renewcommand", "\\providecommand", "\\DeclareMathOperator", "\\DeclareRobustCommand"]) {
      let rest = code;
      for (;;) {
        const i = rest.indexOf(cmd);
        if (i < 0) break;
        rest = rest.slice(i + cmd.length).replace(/^\*+/, "").trimStart();
        // Name is either {\foo} or \foo
        let name: string | null = null;
        if (rest.startsWith("{")) {
          const r = rest.slice(1);
          if (r.startsWith("\\")) name = r.slice(1).split("}")[0].trim();
        } else if (rest.startsWith("\\")) {
          name = /^[A-Za-z]*/.exec(rest.slice(1))![0];
        }
        if (!name || !isAlpha(name)) continue;
        const p = rest.indexOf(name);
        const after = (p >= 0 ? rest.slice(p + name.length) : "").replace(/^\}+/, "").trimStart();
        let args = 0;
        if (after.startsWith("[")) {
          const n = parseInt(after.slice(1).split("]")[0].trim(), 10);
          if (!Number.isNaN(n) && n >= 0) args = n;
        }
        macros.push({ name, args: Math.min(args, 9), file });
      }
    }
    // \def\foo or \def\foo#1#2
    let rest = code;
    for (;;) {
      const i = rest.indexOf("\\def\\");
      if (i < 0) break;
      rest = rest.slice(i + 5);
      const name = /^[A-Za-z]*/.exec(rest)![0];
      if (name) {
        const params = (rest.slice(name.length).split("{")[0].match(/#/g) ?? []).length;
        macros.push({ name, args: Math.min(params, 9), file });
      }
    }
    for (const cmd of ["\\newenvironment{", "\\renewenvironment{", "\\newtheorem{", "\\newtheorem*{"]) {
      let rest = code;
      for (;;) {
        const i = rest.indexOf(cmd);
        if (i < 0) break;
        rest = rest.slice(i + cmd.length);
        const end = rest.indexOf("}");
        if (end >= 0) {
          const name = rest.slice(0, end).trim();
          if (name) envs.push(name);
        }
      }
    }
  }
  return [macros, envs];
}

export function bibEntries(text: string): Citation[] {
  const out: Citation[] = [];
  let rest = text;
  for (;;) {
    const at = rest.indexOf("@");
    if (at < 0) break;
    rest = rest.slice(at + 1);
    const open = rest.search(/[{(]/);
    if (open < 0) break;
    const kind = rest.slice(0, open).trim().toLowerCase();
    const body = rest.slice(open + 1);
    if (["comment", "string", "preamble"].includes(kind) || /\s/.test(kind)) continue;
    const comma = body.indexOf(",");
    if (comma < 0) continue;
    const key = body.slice(0, comma).trim();
    if (!key || /\s/.test(key)) continue;
    // Look for a title field before the next entry starts.
    const next = body.indexOf("\n@");
    out.push({ key, title: titleOf(body.slice(comma, next < 0 ? body.length : next)) });
    rest = body;
  }
  return out;
}

function titleOf(entry: string): string | null {
  const lower = entry.toLowerCase();
  let search = 0;
  for (;;) {
    const at = lower.indexOf("title", search);
    if (at < 0) return null;
    const beforeOk = at === 0 || !/[a-z0-9]/i.test(lower[at - 1]);
    if (beforeOk && lower.slice(at + 5).trimStart().startsWith("=")) {
      const value = entry.slice(at + 5).trimStart().slice(1).trimStart();
      let cleaned: string;
      if (value.startsWith("{")) {
        let depth = 0;
        cleaned = "";
        for (const c of value) {
          if (c === "{") { depth++; continue; }
          if (c === "}") { depth--; if (depth === 0) break; continue; }
          cleaned += c;
        }
      } else if (value.startsWith('"')) {
        cleaned = value.slice(1).split('"')[0];
      } else return null;
      const t = cleaned.split(/\s+/).filter(Boolean).join(" ");
      return t || null;
    }
    search = at + 5;
  }
}
