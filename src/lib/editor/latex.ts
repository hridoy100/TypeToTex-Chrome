// A small LaTeX tokenizer for CodeMirror. It recognises commands, sectioning,
// environments, math, comments and braces; enough for clear highlighting
// without a full parser.
import { StreamLanguage, type StreamParser } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";

export interface LatexState {
  /** Inside $...$ or \(...\): "inline"; inside $$...$$ or \[...\]: "display". */
  math: "inline" | "display" | null;
  /** Set right after \begin or \end so the following {name} is styled as an environment. */
  expectEnv: boolean;
  /** Set after a sectioning command so its title argument stands out. */
  expectHeading: boolean;
  braceDepth: number;
}

const SECTIONING = new Set([
  "part", "chapter", "section", "subsection", "subsubsection", "paragraph", "subparagraph",
  "title", "caption",
]);

const DEFINITIONS = new Set([
  "newcommand", "renewcommand", "providecommand", "newenvironment", "renewenvironment",
  "def", "let", "DeclareMathOperator",
]);

const REFERENCES = new Set(["label", "ref", "eqref", "pageref", "autoref", "cref", "Cref", "cite", "citep", "citet", "input", "include", "includegraphics", "bibliography", "usepackage", "documentclass"]);

export const latexParser: StreamParser<LatexState> = {
  name: "latex",
  startState: () => ({ math: null, expectEnv: false, expectHeading: false, braceDepth: 0 }),
  copyState: (s) => ({ ...s }),

  token(stream, state) {
    if (stream.eatSpace()) return null;

    // Comments run to end of line (an escaped \% is handled by the command branch).
    if (stream.peek() === "%") {
      stream.skipToEnd();
      return "comment";
    }

    if (state.expectEnv && stream.match(/^\{[A-Za-z*]+\}/)) {
      state.expectEnv = false;
      return "typeName";
    }
    state.expectEnv = false;

    if (stream.peek() === "\\") {
      stream.next();
      // Math delimiters spelled as commands.
      if (stream.eat("(")) { state.math = "inline"; return "keyword"; }
      if (stream.eat("[")) { state.math = "display"; return "keyword"; }
      if (stream.eat(")") || stream.eat("]")) { state.math = null; return "keyword"; }

      if (stream.match(/^[A-Za-z@]+\*?/)) {
        const name = stream.current().slice(1).replace(/\*$/, "");
        if (name === "begin" || name === "end") { state.expectEnv = true; return "keyword"; }
        if (SECTIONING.has(name)) { state.expectHeading = true; return "heading"; }
        if (DEFINITIONS.has(name)) return "definitionKeyword";
        if (REFERENCES.has(name)) return "link";
        return state.math ? "variableName.special" : "tagName";
      }
      stream.next(); // escaped single character like \% or \{
      return "escape";
    }

    if (stream.peek() === "$") {
      if (stream.match("$$")) {
        state.math = state.math === "display" ? null : "display";
      } else {
        stream.next();
        state.math = state.math === "inline" ? null : "inline";
      }
      return "keyword";
    }

    if (stream.eat("{")) {
      state.braceDepth++;
      if (state.expectHeading) {
        // Style the whole heading argument on this line.
        stream.match(/^[^}]*/);
        if (stream.eat("}")) state.braceDepth--;
        state.expectHeading = false;
        return "heading";
      }
      return "brace";
    }
    if (stream.eat("}")) {
      state.braceDepth = Math.max(0, state.braceDepth - 1);
      return "brace";
    }
    if (stream.eat("[") || stream.eat("]")) return "squareBracket";
    if (stream.eat("&")) return "operator";

    state.expectHeading = false;
    if (state.math) {
      if (stream.match(/^[0-9.]+/)) return "number";
      stream.next();
      return /[=+\-*/<>^_]/.test(stream.current()) ? "operator" : "variableName";
    }
    stream.match(/^[^\\%${}[\]&\s]+/) || stream.next();
    return null;
  },

  languageData: {
    commentTokens: { line: "%" },
    closeBrackets: { brackets: ["{", "[", "(", "$"] },
  },

  tokenTable: {
    heading: t.heading,
    typeName: t.typeName,
    definitionKeyword: t.definitionKeyword,
    link: t.link,
    escape: t.escape,
    brace: t.brace,
    squareBracket: t.squareBracket,
  },
};

export const latex = StreamLanguage.define(latexParser);
