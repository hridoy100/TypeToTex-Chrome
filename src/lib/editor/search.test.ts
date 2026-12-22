import { describe, expect, it } from "vitest";
import { SearchQuery, getSearchQuery } from "@codemirror/search";
import { EditorState } from "@codemirror/state";
import { findAndReplace, matchStatus, matchesOf } from "./search";

const doc = "\\newcommand{\\x}{X}\n\\textbf{Net} network net\n\\ref{net}";
const state = EditorState.create({ doc, extensions: findAndReplace });
const query = (search: string, more = {}) => new SearchQuery({ search, literal: true, ...more });
const found = (q: SearchQuery) => matchesOf(state, q).map((m) => doc.slice(m.from, m.to));

describe("find", () => {
  it("finds LaTeX commands, not the line break or tab their first letters could mean", () => {
    for (const command of ["\\newcommand", "\\textbf", "\\ref"]) expect(found(query(command))).toEqual([command]);
    const selected = EditorState.create({ doc, selection: { anchor: 0, head: 11 }, extensions: findAndReplace });
    expect(getSearchQuery(selected).literal).toBe(true);
  });

  it("follows its options", () => {
    expect(found(query("net"))).toHaveLength(4);
    expect(found(query("net", { caseSensitive: true }))).toHaveLength(3);
    expect(found(query("net", { wholeWord: true }))).toHaveLength(3);
    expect(found(query("\\\\[a-z]+\\{", { regexp: true }))).toHaveLength(3);
    expect(found(query("z*", { regexp: true }))).toEqual([]);
  });

  it("says which match is selected, or why there is none", () => {
    const say = (q: SearchQuery, at = { from: 0, to: 0 }) => matchStatus(q, matchesOf(state, q), at);
    const net = query("net");
    expect(say(net)).toBe("4 found");
    expect(say(net, matchesOf(state, net)[1])).toBe("2 of 4");
    expect(say(query("zebra"))).toBe("No results");
    expect(say(query("(", { regexp: true }))).toBe("Invalid pattern");
    expect(say(query(""))).toBe("");
  });
});
