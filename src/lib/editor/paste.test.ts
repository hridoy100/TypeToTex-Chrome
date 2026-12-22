import { describe, expect, it } from "vitest";
import { takesProse, unwrap } from "./paste";

const same = (text: string) => expect(unwrap(text)).toBe(text);

/** Break text as a window of this width would. */
function wrap(text: string, width: number, margin = ""): string {
  const lines = [""];
  for (const word of text.split(" ")) {
    const last = lines[lines.length - 1];
    if (last && last.length + 1 + word.length > width) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  return lines.map((l) => margin + l).join("\n");
}

const A = "Time-sensitive networks give every frame a bounded delay. We show that frame preemption lowers the worst case for express traffic, as \\cite{a} reports, while the cost for other traffic stays below $5\\%$ in all runs we made. The gain grows with the load.";
const B = "A second paragraph follows here, with enough words to be broken over several lines by any window that isn't very wide at all.";

describe("unwrap", () => {
  it("joins lines broken by a window of any width", () => {
    for (const w of [45, 60, 72, 80, 100]) expect(unwrap(`${wrap(A, w)}\n\n${wrap(B, w)}`)).toBe(`${A}\n\n${B}`);
    expect(unwrap(wrap(A, 70, "  "))).toBe(A);
  });

  it("joins inside list items, not between them", () => {
    const text = `\\begin{itemize}\n  \\item ${wrap(A, 60)}\n  \\item Short\n  \\item ${wrap(B, 60)}\n\\end{itemize}`;
    expect(unwrap(text)).toBe(`\\begin{itemize}\n  \\item ${A}\n  \\item Short\n  \\item ${B}\n\\end{itemize}`);
    same("- one thing\n- another thing\n- a third thing");
  });

  it("keeps one sentence per line, and short or uneven lines", () => {
    same("We measured the delay of every frame in the network.\nThe results are in the next section of the paper.\nThey agree with the model.");
    same("Roses are red\nViolets are blue\nSugar is sweet");
    same("This clause is on a line of its own,\nand so is this one,\nbecause its writer likes to see each change on its own line in a diff.");
  });

  it("still joins a line that ends on a word like “the”", () => {
    expect(unwrap("We look at the\nresults.\nThen we stop here.")).toBe("We look at the results.\nThen we stop here.");
  });

  it("tidies spaces only in what it joins", () => {
    expect(unwrap(wrap(A, 60).replace("bounded delay", "bounded\u00a0 delay"))).toBe(A);
    same("Two  spaces on one line");
  });

  it("leaves LaTeX that isn't running text", () => {
    same("\\section{A}\n\\label{sec:a}\nText.");
    same("First line of the address that is long enough \\\\\nsecond line of the address that is long too \\\\\nthird");
    same("Some words here that are long enough to look wrapped % why\nand the next line goes on after the comment here");
    same(`\\begin{tabular}{ll}\n${wrap(B, 50)}\n\\end{tabular}`);
    same(`\\begin{verbatim}\n${wrap(B, 50)}\n\\end{verbatim}`);
    same(`\\begin{equation}\n${wrap(B, 50)}\n\\end{equation}`);
    same("def run(model, data):\n    result = model.fit(data)\n    return result");
    same("Name & Accuracy & Latency of the method in milliseconds \\\\\nOurs & 0.95 & 12");
  });

  it("keeps hyphens where a compound word was broken", () => {
    const text = "We compare our approach with the current state-of-the-art methods on three public datasets of traffic.";
    expect(unwrap(text.replace("state-of-the-art", "state-of-the-\nart"))).toBe(text);
  });
});

it("tidies only where running text goes", () => {
  const doc = "\\begin{document}\nText\n\\begin{verbatim}\nx\n\\end{verbatim}\n\\begin{itemize}\n\\item y\n\\end{itemize}\n% note\n\\end{document}";
  expect(takesProse(doc, doc.indexOf("Text"))).toBe(true);
  expect(takesProse(doc, doc.indexOf("x\n"))).toBe(false);
  expect(takesProse(doc, doc.indexOf("y\n"))).toBe(true);
  expect(takesProse(doc, doc.indexOf("note"))).toBe(false);
});
