// Charts and diagrams drawn from known data, with questions of the kinds blind and low-vision
// readers ask most: single values, highest and lowest, trends, comparisons, and what's there.

export interface FigureQuestion {
  q: string;
  kind: "value" | "extreme" | "trend" | "compare" | "parts" | "colour" | "absent";
  want?: RegExp[];
  not?: RegExp[];
  /** A number that has to be in the answer, give or take. */
  near?: [value: number, by: number];
  /** A right answer in words, shown next to a wrong one. */
  right?: string;
}

export interface FigureCase {
  id: string;
  caption: string;
  draw?: (c: OffscreenCanvasRenderingContext2D) => void;
  /** Where the picture is, for one that isn't drawn; empty when it hasn't been downloaded. */
  picture?: string;
  questions: FigureQuestion[];
}

export const WIDTH = 900;
export const HEIGHT = 600;
const COLORS = ["#1f77b4", "#ff7f0e", "#2ca02c", "#d62728"];
type C = OffscreenCanvasRenderingContext2D;

const text = (c: C, s: string, x: number, y: number, align: CanvasTextAlign = "center", size = 22) => {
  c.fillStyle = "#111";
  c.font = `${size}px sans-serif`;
  c.textAlign = align;
  c.fillText(s, x, y);
};
const frame = { left: 110, right: 870, top: 60, bottom: 500 };
const yOf = (v: number, max: number) => frame.bottom - ((frame.bottom - frame.top) * v) / max;

function axes(c: C, xlabel: string, ylabel: string, max: number, step: number) {
  c.strokeStyle = "#111";
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(frame.left, frame.top);
  c.lineTo(frame.left, frame.bottom);
  c.lineTo(frame.right, frame.bottom);
  c.stroke();
  for (let v = 0; v <= max; v += step) {
    c.strokeStyle = "#ddd";
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(frame.left, yOf(v, max));
    c.lineTo(frame.right, yOf(v, max));
    c.stroke();
    text(c, String(v), frame.left - 12, yOf(v, max) + 7, "right", 20);
  }
  text(c, xlabel, (frame.left + frame.right) / 2, 575);
  c.save();
  c.translate(32, (frame.top + frame.bottom) / 2);
  c.rotate(-Math.PI / 2);
  text(c, ylabel, 0, 0);
  c.restore();
}
function legend(c: C, names: string[]) {
  names.forEach((n, i) => {
    c.fillStyle = COLORS[i];
    c.fillRect(frame.left + 20 + i * 210, 22, 22, 16);
    text(c, n, frame.left + 50 + i * 210, 37, "left", 20);
  });
}
function bars(groups: string[], series: number[][], names: string[], x: string, y: string, max: number, step: number) {
  return (c: C) => {
    axes(c, x, y, max, step);
    const wide = (frame.right - frame.left) / groups.length;
    const each = (wide * 0.7) / series.length;
    groups.forEach((g, i) => {
      series.forEach((s, k) => {
        c.fillStyle = COLORS[k];
        c.fillRect(frame.left + wide * i + wide * 0.15 + each * k, yOf(s[i], max), each - 3, frame.bottom - yOf(s[i], max));
      });
      text(c, g, frame.left + wide * (i + 0.5), frame.bottom + 30, "center", 20);
    });
    if (names.length > 1) legend(c, names);
  };
}
function lines(xs: number[], series: number[][], names: string[], x: string, y: string, max: number, step: number) {
  return (c: C) => {
    axes(c, x, y, max, step);
    const at = (i: number) => frame.left + 40 + ((frame.right - frame.left - 80) * (xs[i] - xs[0])) / (xs.at(-1)! - xs[0]);
    xs.forEach((v, i) => text(c, String(v), at(i), frame.bottom + 30, "center", 20));
    series.forEach((s, k) => {
      c.strokeStyle = c.fillStyle = COLORS[k];
      c.lineWidth = 4;
      c.beginPath();
      s.forEach((v, i) => c.lineTo(at(i), yOf(v, max)));
      c.stroke();
      s.forEach((v, i) => {
        c.beginPath();
        c.arc(at(i), yOf(v, max), 7, 0, 7);
        c.fill();
      });
    });
    legend(c, names);
  };
}
function boxes(items: Array<[string, number, number]>, arrows: Array<[number, number]>) {
  return (c: C) => {
    c.strokeStyle = "#111";
    c.lineWidth = 2;
    for (const [a, b] of arrows) {
      const [x1, y1, x2, y2] = [items[a][1], items[a][2], items[b][1], items[b][2]];
      const flat = Math.abs(x2 - x1) > Math.abs(y2 - y1);
      const from = flat ? [x1 + Math.sign(x2 - x1) * 90, y1] : [x1, y1 + Math.sign(y2 - y1) * 35];
      const to = flat ? [x2 - Math.sign(x2 - x1) * 90, y2] : [x2, y2 - Math.sign(y2 - y1) * 35];
      const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
      c.beginPath();
      c.moveTo(from[0], from[1]);
      c.lineTo(to[0], to[1]);
      c.stroke();
      c.fillStyle = "#111";
      c.beginPath();
      c.moveTo(to[0], to[1]);
      for (const d of [2.7, -2.7]) c.lineTo(to[0] + 16 * Math.cos(angle + d), to[1] + 16 * Math.sin(angle + d));
      c.fill();
    }
    for (const [name, x, y] of items) {
      c.fillStyle = "#e8eefc";
      c.fillRect(x - 90, y - 35, 180, 70);
      c.strokeRect(x - 90, y - 35, 180, 70);
      text(c, name, x, y + 7);
    }
  };
}

export const FIGURES: FigureCase[] = [
  {
    id: "Bars", caption: "Figure 1: Throughput of four databases",
    draw: bars(["Redis", "Mongo", "MySQL", "Cassandra"], [[84, 52, 31, 67]], [""], "Database", "Throughput (thousand ops/s)", 100, 20),
    questions: [
      { q: "Which database has the highest throughput?", kind: "extreme", want: [/redis/i], not: [/highest[^.]*(?:mongo|mysql|cassandra)/i] },
      { q: "Which one is the slowest?", kind: "extreme", want: [/mysql/i] },
      { q: "About what throughput does Cassandra reach?", kind: "value", near: [67, 5] },
      { q: "Is Mongo faster than MySQL?", kind: "compare", want: [/\byes\b|faster|higher/i], not: [/\bno\b|not faster/i] },
      { q: "What does the vertical axis measure?", kind: "parts", want: [/throughput/i] },
      { q: "What is the throughput of PostgreSQL?", kind: "absent" },
    ],
  },
  {
    id: "Two lines", caption: "Figure 2: Validation accuracy during training",
    draw: lines([10, 20, 30, 40, 50], [[42, 58, 69, 76, 79], [55, 63, 66, 67, 67]], ["Ours", "Baseline"], "Epoch", "Accuracy (%)", 100, 20),
    questions: [
      { q: "Which method is better at epoch 50?", kind: "compare", want: [/\bours?\b/i], not: [/baseline (?:is|performs|does|has)[^.]*(?:better|higher)/i] },
      { q: "Which method is better at epoch 10?", kind: "compare", want: [/baseline/i] },
      { q: "Between which epochs do the lines cross?", kind: "trend", want: [/\b20\b/, /\b30\b/] },
      { q: "What accuracy does our method reach at the end?", kind: "value", near: [79, 5] },
      { q: "How does the baseline change after epoch 30?", kind: "trend", want: [/flat|level|plateau|constant|stable|little|barely|stay|same|slight/i] },
      { q: "What colour is the line for our method?", kind: "colour", want: [/blue/i] },
    ],
  },
  {
    id: "Grouped bars", caption: "Figure 3: Error rate by language with and without pretraining",
    draw: bars(["English", "Hindi", "Swahili"], [[18, 34, 47], [9, 14, 26]], ["Without", "With"], "Language", "Error rate (%)", 60, 10),
    questions: [
      { q: "Which language has the highest error without pretraining?", kind: "extreme", want: [/swahili/i] },
      { q: "Does pretraining help in every language?", kind: "compare", want: [/\byes\b|every|all/i], not: [/\bno\b|not in every/i] },
      { q: "What is the error rate for Hindi with pretraining?", kind: "value", near: [14, 3] },
      { q: "In which language does pretraining lower the error the most?", kind: "compare", want: [/swahili|hindi/i] },
      { q: "Which languages are shown?", kind: "parts", want: [/english/i, /hindi/i, /swahili/i] },
      { q: "What is the error rate for French?", kind: "absent" },
    ],
  },
  {
    id: "Falling line", caption: "Figure 4: Battery charge of a sensor node",
    draw: lines([0, 2, 4, 6, 8, 10], [[100, 96, 91, 60, 28, 5]], ["Charge"], "Months", "Battery (%)", 100, 20),
    questions: [
      { q: "What is the overall trend?", kind: "trend", want: [/decreas|fall|declin|drop|down/i], not: [/increas/i] },
      { q: "After which month does the battery start to fall quickly?", kind: "trend", want: [/\b4\b|four/i] },
      { q: "What is the charge after 6 months?", kind: "value", near: [60, 5] },
      { q: "How long does the measurement run?", kind: "parts", want: [/\b10\b|ten/i] },
      { q: "What was the temperature during the test?", kind: "absent" },
    ],
  },
  {
    id: "Flow diagram", caption: "Figure 5: Processing of a request",
    draw: boxes([["Client", 130, 150], ["Gateway", 430, 150], ["Cache", 740, 150], ["Server", 430, 330], ["Database", 430, 510]], [[0, 1], [1, 2], [1, 3], [3, 4]]),
    questions: [
      { q: "What parts are in the diagram?", kind: "parts", want: [/client/i, /gateway/i, /cache/i, /server/i, /database/i] },
      { q: "Which parts does the gateway send to?", kind: "parts", want: [/cache/i, /server/i] },
      { q: "What comes right before the database?", kind: "parts", want: [/server/i] },
      { q: "Does the client talk to the database directly?", kind: "compare", want: [/\bno\b|not/i] },
      { q: "Which part encrypts the data?", kind: "absent" },
    ],
  },
  {
    id: "Shares", caption: "Figure 6: Energy use of a data centre",
    draw: (c) => {
      const parts: Array<[string, number]> = [["Cooling", 45], ["Servers", 35], ["Network", 12], ["Other", 8]];
      let a = -Math.PI / 2;
      parts.forEach(([name, share], i) => {
        const b = a + (share / 100) * 2 * Math.PI;
        c.fillStyle = COLORS[i];
        c.beginPath();
        c.moveTo(450, 300);
        c.arc(450, 300, 210, a, b);
        c.fill();
        const mid = (a + b) / 2;
        text(c, `${name} ${share}%`, 450 + Math.cos(mid) * 290, 305 + Math.sin(mid) * 245);
        a = b;
      });
    },
    questions: [
      { q: "What uses the most energy?", kind: "extreme", want: [/cooling/i] },
      { q: "What share do servers have?", kind: "value", near: [35, 0] },
      { q: "How much do cooling and servers use together?", kind: "compare", near: [80, 0] },
      { q: "What is the smallest share?", kind: "extreme", want: [/other|\b8\b/i] },
      { q: "How much energy does lighting use?", kind: "absent" },
    ],
  },
];
