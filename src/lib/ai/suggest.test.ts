import { describe, expect, it } from "vitest";
import { CURSOR, cleanSuggestion, suggestPrompt } from "./suggest";

const ctx = (prefix: string, suffix = "") => ({ prefix, suffix });

describe("cleanSuggestion", () => {
  it("keeps a plain continuation", () => {
    expect(cleanSuggestion("reduces latency by half.", ctx("Our scheduler "))).toBe("reduces latency by half.");
  });

  it("drops a repeated line and an echoed document", () => {
    expect(cleanSuggestion("Our scheduler reduces latency.", ctx("Intro.\nOur scheduler "))).toBe("reduces latency.");
    expect(cleanSuggestion(`Our scheduler ${CURSOR}reduces latency.`, ctx("Our scheduler "))).toBe("reduces latency.");
  });

  it("keeps one line, without fences or quotes", () => {
    expect(cleanSuggestion("```\nreduces latency.\nMore text\n```", ctx("It "))).toBe("reduces latency.");
    expect(cleanSuggestion('"reduces latency."', ctx("It "))).toBe("reduces latency.");
  });

  it("doesn't close what's already closed after the cursor", () => {
    expect(cleanSuggestion("Related Work}", ctx("\\section{", "}"))).toBe("Related Work");
    expect(cleanSuggestion("x^2 + y^2$", ctx("where $", "$"))).toBe("x^2 + y^2");
  });

  it("gives nothing for empty, punctuation-only or present text", () => {
    expect(cleanSuggestion("  ", ctx("It "))).toBeNull();
    expect(cleanSuggestion("...", ctx("It "))).toBeNull();
    expect(cleanSuggestion("the end", ctx("It is ", "the end of it"))).toBeNull();
  });

  it("shortens a long reply at a sentence end", () => {
    const long = "is fast. " + "word ".repeat(40);
    expect(cleanSuggestion(long, ctx("It "))).toBe("is fast.");
  });
});

describe("suggestPrompt", () => {
  it("marks the cursor", () => {
    expect(suggestPrompt(ctx("a b ", " c"))).toBe(`a b ${CURSOR} c`);
  });
});
