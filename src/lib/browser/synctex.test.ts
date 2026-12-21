import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { forward, inverse, parseSyncTex } from "./synctex";

// Built by BusyTeX pdflatex from:
//   1 \documentclass{article}
//   2 \usepackage{amsmath,graphicx,hyperref}
//   3 \begin{document}
//   4 \section{Hello}\label{s}
//   5 See Section~\ref{s} and \cite{knuth}. $E=mc^2$
//   6 \bibliographystyle{plain}\bibliography{refs}
//   7 \end{document}
const text = gunzipSync(readFileSync(new URL("./fixtures/main.synctex.gz", import.meta.url))).toString("utf8");
const sync = parseSyncTex(text);
const DIR = "/home/web_user/project_dir";

describe("synctex", () => {
  it("reads inputs and records", () => {
    expect(sync.inputs.get(1)).toBe("/home/web_user/project_dir/./main.tex");
    expect(sync.boxes.length).toBeGreaterThan(10);
    expect(sync.leaves.length).toBeGreaterThan(5);
  });

  it("finds a source line in the PDF", () => {
    const heading = forward(sync, DIR, "main.tex", 4)!;
    expect(heading.page).toBe(1);
    // The heading sits near the top of a letter page, inside the text block.
    expect(heading.y).toBeGreaterThan(100);
    expect(heading.y).toBeLessThan(160);
    expect(heading.x).toBeGreaterThan(100);
    expect(heading.height).toBeGreaterThan(5);
    expect(heading.height).toBeLessThan(30);
    const body = forward(sync, DIR, "main.tex", 5)!;
    expect(body.y).toBeGreaterThan(heading.y);
  });

  it("accepts the file name without .tex and ignores other files", () => {
    expect(forward(sync, DIR, "main", 4)).toEqual(forward(sync, DIR, "main.tex", 4));
    expect(forward(sync, DIR, "other.tex", 4)).toBeNull();
  });

  it("finds the source line for a point in the PDF", () => {
    const heading = forward(sync, DIR, "main.tex", 4)!;
    const spot = inverse(sync, DIR, 1, heading.x + 10, heading.y + heading.height / 2);
    expect(spot).toEqual({ file: "main.tex", line: 4 });
    const body = forward(sync, DIR, "main.tex", 5)!;
    expect(inverse(sync, DIR, 1, body.x + 20, body.y + body.height / 2)).toEqual({ file: "main.tex", line: 5 });
  });

  it("falls back to the nearest record in a margin", () => {
    const spot = inverse(sync, DIR, 1, 20, 140);
    expect(spot?.file).toBe("main.tex");
  });
});

describe("synctex quirks", () => {
  // TeX credits the last line of a paragraph to the source line that ends it
  // (here the \section on line 10), so line 10 has records on two baselines.
  const quirk = parseSyncTex(`SyncTeX Version:1
Input:1:/p/./main.tex
Input:2:/p/./chapters/method.tex
Unit:1
Magnification:1000
Content:
{1
[1,1:0,0:40000000,50000000,0
(1,10:8799518,22921066:22609920,455111,127431
x2,2:8899518,22921066
x1,10:9473084,22921066
k1,10:31409438,22921066:11233945
)
(1,10:8799518,25088302:22609920,655359,0
(1,10:8799518,25088302:1592523,608173,0
g1,10:8799518,25088302
x1,10:9330359,25088302
)
g1,10:10392041,25088302
x1,10:15242793,25088302
k1,10:31409438,25088302:16166645
g1,10:31409438,25088302
)
]
}1
`);

  it("highlights the heading's own line, not the paragraph it ended", () => {
    const spot = forward(quirk, "/p", "main.tex", 10)!;
    const sp = (v: number) => (v / 65536) * (72 / 72.27);
    expect(spot.y).toBeCloseTo(sp(25088302 - 655359), 1);
    expect(spot.width).toBeCloseTo(sp(22609920), 1);
  });

  it("maps a click on the heading back to line 10", () => {
    const sp = (v: number) => (v / 65536) * (72 / 72.27);
    expect(inverse(quirk, "/p", 1, sp(15242793), sp(25088302) - 3)).toEqual({ file: "main.tex", line: 10 });
  });

  // The last paragraph of an \input file, ended by \end{document} in main.tex:
  // the line's box and its first record carry main.tex:9, the rest the file's own line.
  const ended = parseSyncTex(`SyncTeX Version:1
Input:1:/p/./main.tex
Input:6:/p/./chap/one.tex
Unit:1
Magnification:1000
Content:
{1
[1,9:0,0:40000000,50000000,0
(1,9:8799518,14689560:22609920,455111,127431
x1,9:11061426,14689560
g6,3:11279879,14689560
x6,3:14196239,14689560
g6,3:14414692,14689560
)
]
}1
`);

  it("maps a word to the file it came from, not the line that ended its paragraph", () => {
    const sp = (v: number) => (v / 65536) * (72 / 72.27);
    expect(inverse(ended, "/p", 1, sp(9000000), sp(14689560) - 3)).toEqual({ file: "chap/one.tex", line: 3 });
  });
});
