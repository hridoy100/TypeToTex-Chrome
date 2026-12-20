import { describe, expect, it } from "vitest";
import { StringStream } from "@codemirror/language";
import { latexParser, type LatexState } from "./latex";

function tokens(line: string, state: LatexState = latexParser.startState!(2)) {
  const out: Array<[string, string | null]> = [];
  const stream = new StringStream(line, 2, 2);
  while (!stream.eol()) {
    const style = latexParser.token(stream, state);
    const text = stream.current();
    if (text.trim()) out.push([text, style]);
    stream.start = stream.pos;
  }
  return { out, state };
}

describe("latex tokenizer", () => {
  it("marks comments to end of line", () => {
    expect(tokens("text % note \\cmd").out.at(-1)).toEqual(["% note \\cmd", "comment"]);
  });

  it("keeps an escaped percent out of comments", () => {
    const { out } = tokens("50\\% done");
    expect(out).toContainEqual(["\\%", "escape"]);
    expect(out.some(([, s]) => s === "comment")).toBe(false);
  });

  it("styles environment names after begin and end", () => {
    const { out } = tokens("\\begin{figure*}");
    expect(out).toEqual([["\\begin", "keyword"], ["{figure*}", "typeName"]]);
  });

  it("treats section titles as headings", () => {
    const { out } = tokens("\\section{Results}");
    expect(out).toEqual([["\\section", "heading"], ["{Results}", "heading"]]);
  });

  it("tracks inline and display math across lines", () => {
    const first = tokens("see $x + 1");
    expect(first.state.math).toBe("inline");
    const second = tokens("= 2$ ok", first.state);
    expect(second.state.math).toBeNull();
    expect(second.out[0]).toEqual(["=", "operator"]);

    expect(tokens("\\[ a \\]").state.math).toBeNull();
    expect(tokens("$$ a").state.math).toBe("display");
  });
});
