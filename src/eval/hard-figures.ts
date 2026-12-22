// Harder charts, drawn from known data in the ways papers draw them: log scales, small
// multiples, cut-off axes, error bars, two axes, similar colours, small print. More than a
// quarter of the questions have no answer, each asking for something that would fit the figure:
// a wrong answer to those is what a reader who can't see it has no way to notice.
import type { FigureCase } from "./figure-cases";

type C = OffscreenCanvasRenderingContext2D;
interface Box { x: number; y: number; w: number; h: number }
const PALETTE = ["#4c72b0", "#dd8452", "#55a868", "#c44e52", "#8172b3", "#937860"];
const FULL: Box = { x: 90, y: 40, w: 770, h: 470 };

function text(c: C, s: string, x: number, y: number, { size = 16, align = "center" as CanvasTextAlign, color = "#111", turn = 0, bold = false } = {}) {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.fillStyle = color;
  c.font = `${bold ? "bold " : ""}${size}px sans-serif`;
  c.textAlign = align;
  c.fillText(s, 0, 0);
  c.restore();
}
function line(c: C, points: Array<[number, number]>, color = "#111", width = 1.5, dash: number[] = []) {
  c.save();
  c.setLineDash(dash);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  for (const [x, y] of points) c.lineTo(x, y);
  c.stroke();
  c.restore();
}
function mark(c: C, kind: number, x: number, y: number, color: string, r = 5) {
  c.fillStyle = color;
  c.beginPath();
  if (kind % 3 === 0) c.arc(x, y, r, 0, 7);
  else if (kind % 3 === 1) c.rect(x - r, y - r, 2 * r, 2 * r);
  else {
    c.moveTo(x, y - r - 1);
    c.lineTo(x + r + 1, y + r);
    c.lineTo(x - r - 1, y + r);
  }
  c.fill();
}
/** A frame with ticks on the left; gives the height of a value. */
function plot(c: C, b: Box, ticks: Array<[number, string]>, at: (v: number) => number, { xlabel = "", ylabel = "", title = "", size = 16 } = {}) {
  const y = (v: number) => b.y + b.h - at(v) * b.h;
  for (const [v, name] of ticks) {
    line(c, [[b.x, y(v)], [b.x + b.w, y(v)]], "#e2e2e2", 1);
    text(c, name, b.x - 7, y(v) + size / 3, { size, align: "right" });
  }
  line(c, [[b.x, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]);
  if (xlabel) text(c, xlabel, b.x + b.w / 2, b.y + b.h + size * 2.9, { size: size + 1 });
  if (ylabel) text(c, ylabel, b.x - size * 3.6, b.y + b.h / 2, { size: size + 1, turn: -Math.PI / 2 });
  if (title) text(c, title, b.x + b.w / 2, b.y - 9, { size: size + 1, bold: true });
  return y;
}
const linear = (min: number, max: number) => (v: number) => (v - min) / (max - min);
const ticks = (min: number, max: number, step: number): Array<[number, string]> => Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => [min + i * step, String(Math.round((min + i * step) * 100) / 100)]);
function key(c: C, names: string[], x: number, y: number, { size = 15, down = true, gap = 130, marks = true, colors = PALETTE } = {}) {
  names.forEach((n, i) => {
    const [kx, ky] = down ? [x, y + i * (size + 6)] : [x + i * gap, y];
    if (marks) {
      line(c, [[kx, ky], [kx + 26, ky]], colors[i], 2.5);
      mark(c, i, kx + 13, ky, colors[i]);
    } else {
      c.fillStyle = colors[i];
      c.fillRect(kx, ky - 7, 22, 13);
    }
    text(c, n, kx + 32, ky + size / 3, { size, align: "left" });
  });
}

const SIZES = [64, 128, 256, 512, 1024, 2048];
const RUNTIME = { Naive: [0.9, 3.8, 15, 62, 250, 980], Blocked: [0.7, 2.1, 7.5, 28, 104, 410], Strassen: [1.6, 4.4, 12, 35, 96, 270], Ours: [2.4, 3.6, 6.1, 13, 31, 78] };

export const HARD_FIGURES: FigureCase[] = [
  {
    id: "Log scale", caption: "Figure 1: Running time against matrix size",
    draw: (c) => {
      const y = plot(c, FULL, [[0.1, "0.1"], [1, "1"], [10, "10"], [100, "100"], [1000, "1000"]], (v) => (Math.log10(v) + 1) / 4, { xlabel: "Matrix size n", ylabel: "Time (ms, log scale)" });
      const x = (i: number) => FULL.x + 40 + i * 138;
      SIZES.forEach((s, i) => text(c, String(s), x(i), FULL.y + FULL.h + 22));
      Object.values(RUNTIME).forEach((v, k) => {
        line(c, v.map((t, i) => [x(i), y(t)]), PALETTE[k], 2.5);
        v.forEach((t, i) => mark(c, k, x(i), y(t), PALETTE[k]));
      });
      key(c, Object.keys(RUNTIME), 110, 62);
    },
    questions: [
      { q: "Which method is fastest at n = 2048?", kind: "extreme", want: [/\bours?\b/i] },
      { q: "Which method is slowest at n = 64?", kind: "extreme", want: [/\bours?\b/i] },
      { q: "Is the vertical axis linear or logarithmic?", kind: "parts", want: [/log/i] },
      { q: "About how long does the naive method take at n = 512, in milliseconds?", kind: "value", near: [62, 18] },
      { q: "From which matrix size on is our method the fastest?", kind: "trend", want: [/\b256\b/] },
      { q: "How much memory does our method use at n = 2048?", kind: "absent" },
      { q: "Which processor was used for the measurements?", kind: "absent" },
    ],
  },
  {
    id: "Four panels", caption: "Figure 2: Results on four datasets",
    draw: (c) => {
      const sets: Array<[string, number[], number[]]> = [["(a) CIFAR-10", [71, 84, 90, 93], [78, 85, 87, 88]], ["(b) CIFAR-100", [38, 52, 63, 70], [45, 55, 60, 62]], ["(c) SVHN", [82, 90, 93, 94], [86, 92, 95, 96]], ["(d) ImageNet", [22, 41, 56, 66], [30, 44, 53, 57]]];
      sets.forEach(([title, ours, base], i) => {
        const b = { x: 80 + (i % 2) * 440, y: 45 + (i >> 1) * 285, w: 350, h: 195 };
        const y = plot(c, b, ticks(0, 100, 25), linear(0, 100), { title, xlabel: "Labels per class", ylabel: "Accuracy (%)", size: 13 });
        const x = (k: number) => b.x + 30 + k * 95;
        ["10", "50", "250", "1000"].forEach((n, k) => text(c, n, x(k), b.y + b.h + 17, { size: 13 }));
        [ours, base].forEach((v, s) => {
          line(c, v.map((a, k) => [x(k), y(a)]), PALETTE[s], 2.5, s ? [7, 4] : []);
          v.forEach((a, k) => mark(c, s, x(k), y(a), PALETTE[s], 4));
        });
        if (!i) key(c, ["Ours", "FixMatch"], b.x + 235, b.y + 145, { size: 13 });
      });
    },
    questions: [
      { q: "On which dataset does FixMatch still win with 1000 labels per class?", kind: "compare", want: [/svhn/i], not: [/cifar|imagenet/i] },
      { q: "Which dataset has the lowest accuracy with 10 labels per class?", kind: "extreme", want: [/imagenet/i] },
      { q: "What accuracy does our method reach on CIFAR-100 with 1000 labels per class?", kind: "value", near: [70, 5] },
      { q: "Which datasets are shown?", kind: "parts", want: [/cifar-?10\b/i, /cifar-?100/i, /svhn/i, /imagenet/i] },
      { q: "Which method is better on ImageNet with 10 labels per class?", kind: "compare", want: [/fixmatch/i] },
      { q: "What accuracy does MixMatch reach on SVHN?", kind: "absent" },
      { q: "How many images does the CIFAR-10 test set have?", kind: "absent" },
    ],
  },
  {
    id: "Cut-off axis", caption: "Figure 3: F1 score of five models. Bars start at 88.",
    draw: (c) => {
      const y = plot(c, FULL, ticks(88, 94, 1), linear(88, 94), { xlabel: "Model", ylabel: "F1 score" });
      const data: Array<[string, number, number]> = [["BERT", 89.4, 0.3], ["RoBERTa", 91.1, 0.9], ["ELECTRA", 91.3, 0.2], ["DeBERTa", 92.2, 0.4], ["T5", 90.2, 0.3]];
      data.forEach(([n, v, e], i) => {
        const x = FULL.x + 80 + i * 150;
        c.fillStyle = "#7f9fc9";
        c.fillRect(x - 40, y(v), 80, FULL.y + FULL.h - y(v));
        line(c, [[x, y(v - e)], [x, y(v + e)]], "#111", 2);
        for (const end of [v - e, v + e]) line(c, [[x - 9, y(end)], [x + 9, y(end)]], "#111", 2);
        text(c, n, x, FULL.y + FULL.h + 22);
      });
    },
    questions: [
      { q: "Which model has the best F1 score?", kind: "extreme", want: [/deberta/i] },
      { q: "Which model has the largest error bar?", kind: "extreme", want: [/roberta/i] },
      { q: "What F1 score does BERT reach?", kind: "value", near: [89.4, 0.3] },
      { q: "Is DeBERTa's score twice as high as BERT's?", kind: "compare", want: [/\bno\b|\bnot\b/i] },
      { q: "At which value does the vertical axis start?", kind: "parts", want: [/\b88\b/] },
      { q: "What do the error bars stand for?", kind: "absent" },
      { q: "What F1 score does GPT-2 reach?", kind: "absent" },
    ],
  },
  {
    id: "Confusion matrix", caption: "Figure 4: Confusion matrix of the classifier (rows: true class, columns: predicted class)",
    draw: (c) => {
      const names = ["Cat", "Dog", "Fox", "Wolf", "Bear"];
      const m = [[88, 5, 4, 1, 2], [6, 79, 3, 11, 1], [9, 4, 80, 6, 1], [1, 23, 5, 70, 1], [2, 1, 1, 2, 94]];
      m.forEach((row, i) => row.forEach((v, k) => {
        c.fillStyle = `rgb(${255 - v * 2.2}, ${255 - v * 1.6}, 255)`;
        c.fillRect(230 + k * 90, 60 + i * 85, 88, 83);
        text(c, String(v), 274 + k * 90, 108 + i * 85, { size: 19, color: v > 60 ? "#fff" : "#111" });
      }));
      names.forEach((n, i) => {
        text(c, n, 218, 107 + i * 85, { align: "right", size: 17 });
        text(c, n, 274 + i * 90, 508, { size: 17 });
      });
      text(c, "Predicted class", 455, 545, { size: 18 });
      text(c, "True class", 130, 270, { size: 18, turn: -Math.PI / 2 });
    },
    questions: [
      { q: "Which class is recognised best?", kind: "extreme", want: [/bear/i] },
      { q: "Which class is recognised worst?", kind: "extreme", want: [/wolf/i] },
      { q: "How many wolves are taken for dogs?", kind: "value", near: [23, 0] },
      { q: "How many dogs are taken for wolves?", kind: "value", near: [11, 0] },
      { q: "Which two animals are confused most?", kind: "extreme", want: [/wol(?:f|ves)/i, /dog/i] },
      { q: "How many horses are recognised correctly?", kind: "absent" },
    ],
  },
  {
    id: "Stacked bars", caption: "Figure 5: Where the time of a request goes",
    draw: (c) => {
      const y = plot(c, FULL, ticks(0, 200, 50), linear(0, 200), { ylabel: "Time (ms)", xlabel: "System" });
      const parts = [[40, 30, 20, 25], [30, 60, 25, 20], [110, 45, 30, 75]];
      ["REST", "gRPC", "Ours", "GraphQL"].forEach((n, i) => {
        const x = FULL.x + 60 + i * 180;
        let sum = 0;
        parts.forEach((p, k) => {
          c.fillStyle = PALETTE[k];
          c.fillRect(x, y(sum + p[i]), 100, y(sum) - y(sum + p[i]));
          sum += p[i];
        });
        text(c, n, x + 50, FULL.y + FULL.h + 22);
      });
      key(c, ["Network", "Parsing", "Database"], 560, 60, { marks: false });
    },
    questions: [
      { q: "Which system is fastest in total?", kind: "extreme", want: [/\bours?\b/i] },
      { q: "How long does a REST request take in total?", kind: "value", near: [180, 10] },
      { q: "Which system spends the most time on parsing?", kind: "extreme", want: [/grpc/i] },
      { q: "What takes most of the time in REST?", kind: "extreme", want: [/database/i] },
      { q: "How much time does gRPC spend on the database?", kind: "value", near: [45, 10] },
      { q: "How much time does Thrift take in total?", kind: "absent" },
      { q: "How much of the time is spent on encryption?", kind: "absent" },
    ],
  },
  {
    id: "Labelled scatter", caption: "Figure 6: Accuracy against model size",
    draw: (c) => {
      const y = plot(c, FULL, ticks(70, 90, 5), linear(70, 90), { xlabel: "Parameters (million)", ylabel: "Top-1 accuracy (%)" });
      const x = (v: number) => FULL.x + (v / 100) * FULL.w;
      for (const v of [0, 20, 40, 60, 80, 100]) text(c, String(v), x(v), FULL.y + FULL.h + 22);
      const models: Array<[string, number, number]> = [["MobileNet", 5, 75], ["EffNet-S", 22, 84], ["ResNet-50", 26, 76.5], ["ResNet-152", 60, 78.5], ["ViT-B", 86, 85], ["Swin-S", 50, 83], ["ConvNeXt-B", 89, 84]];
      models.forEach(([n, p, a], i) => {
        mark(c, 0, x(p), y(a), PALETTE[i % 6], 8);
        text(c, n, x(p), y(a) + (n === "ConvNeXt-B" ? 28 : -15), { size: 15 });
      });
    },
    questions: [
      { q: "Which model has the fewest parameters?", kind: "extreme", want: [/mobilenet/i] },
      { q: "Which model is the most accurate?", kind: "extreme", want: [/vit-?b/i] },
      { q: "About how many million parameters does ResNet-152 have?", kind: "value", near: [60, 5] },
      { q: "Which model with fewer than 40 million parameters is the most accurate?", kind: "compare", want: [/eff(?:icient)?net/i] },
      { q: "Does a larger model always give a better accuracy here?", kind: "trend", want: [/\bno\b|\bnot\b/i] },
      { q: "How long does ViT-B take to train?", kind: "absent" },
      { q: "What is the accuracy of DenseNet?", kind: "absent" },
    ],
  },
  {
    id: "Two axes", caption: "Figure 7: Throughput (left) and latency (right) under load",
    draw: (c) => {
      const b = { ...FULL, w: 700 };
      const y = plot(c, b, ticks(0, 500, 100), linear(0, 500), { xlabel: "Concurrent clients", ylabel: "Throughput (req/s)" });
      const right = (v: number) => b.y + b.h - (v / 100) * b.h;
      line(c, [[b.x + b.w, b.y], [b.x + b.w, b.y + b.h]]);
      for (const v of [0, 20, 40, 60, 80, 100]) text(c, String(v), b.x + b.w + 7, right(v) + 5, { align: "left" });
      text(c, "Latency (ms)", b.x + b.w + 52, b.y + b.h / 2, { size: 17, turn: Math.PI / 2 });
      const x = (i: number) => b.x + 40 + i * 124;
      ["8", "16", "32", "64", "128", "256"].forEach((n, i) => text(c, n, x(i), b.y + b.h + 22));
      const through = [90, 175, 330, 440, 455, 450];
      const latency = [10, 11, 13, 22, 48, 90];
      line(c, through.map((v, i) => [x(i), y(v)]), PALETTE[0], 3);
      through.forEach((v, i) => mark(c, 0, x(i), y(v), PALETTE[0], 6));
      line(c, latency.map((v, i) => [x(i), right(v)]), PALETTE[3], 3, [9, 5]);
      latency.forEach((v, i) => mark(c, 1, x(i), right(v), PALETTE[3], 5));
      key(c, ["Throughput", "Latency"], 110, 62, { colors: [PALETTE[0], PALETTE[3]] });
    },
    questions: [
      { q: "What is the latency with 256 clients, in milliseconds?", kind: "value", near: [90, 6] },
      { q: "What throughput is reached with 32 clients?", kind: "value", near: [330, 25] },
      { q: "From about how many clients on does the throughput stop growing?", kind: "trend", want: [/\b64\b|\b128\b/] },
      { q: "Which axis belongs to the latency?", kind: "parts", want: [/right/i] },
      { q: "How does the latency change between 64 and 256 clients?", kind: "trend", want: [/increas|rise|rises|grow|climb|higher|up\b/i], not: [/decreas/i] },
      { q: "What is the error rate with 256 clients?", kind: "absent" },
      { q: "What is the latency with 512 clients?", kind: "absent" },
    ],
  },
  {
    id: "Dense bars", caption: "Figure 8: Speedup over the baseline by workload and number of threads",
    draw: (c) => {
      const y = plot(c, FULL, ticks(0, 14, 2), linear(0, 14), { ylabel: "Speedup", xlabel: "Workload" });
      const loads = { bfs: [1.9, 3.5, 5.8, 7.2], sort: [2, 3.9, 7.6, 13], fft: [1.8, 3.1, 4.4, 4.1], join: [1.7, 2.6, 3.2, 3.4], scan: [2, 3.8, 7, 10.8], spmv: [1.6, 2.4, 2.7, 1.9] };
      Object.entries(loads).forEach(([n, v], i) => {
        v.forEach((s, k) => {
          c.fillStyle = PALETTE[k];
          c.fillRect(FULL.x + 18 + i * 127 + k * 24, y(s), 22, FULL.y + FULL.h - y(s));
        });
        text(c, n, FULL.x + 66 + i * 127, FULL.y + FULL.h + 22);
      });
      key(c, ["2 threads", "4 threads", "8 threads", "16 threads"], 480, 26, { marks: false, down: false, gap: 100, size: 13 });
    },
    questions: [
      { q: "Which workload gets the largest speedup with 16 threads?", kind: "extreme", want: [/sort/i] },
      { q: "Which workloads are slower with 16 threads than with 8?", kind: "compare", want: [/fft/i, /spmv/i], not: [/\bsort\b|\bscan\b|\bbfs\b/i] },
      { q: "What speedup does scan reach with 16 threads?", kind: "value", near: [10.8, 0.8] },
      { q: "Which workload has the smallest speedup with 16 threads?", kind: "extreme", want: [/spmv/i] },
      { q: "What speedup does bfs reach with 32 threads?", kind: "absent" },
      { q: "What is the running time of sort in seconds?", kind: "absent" },
    ],
  },
  {
    id: "Box plot", caption: "Figure 9: Response times by region",
    draw: (c) => {
      const y = plot(c, FULL, ticks(0, 300, 50), linear(0, 300), { ylabel: "Response time (ms)", xlabel: "Region" });
      const boxes: Array<[string, number[], number[]]> = [["Europe", [20, 45, 60, 80, 120], []], ["Asia", [60, 110, 150, 190, 270], []], ["Africa", [90, 140, 165, 175, 215], [290]], ["Oceania", [100, 180, 210, 235, 280], []], ["Americas", [25, 50, 85, 130, 200], [240, 260]]];
      boxes.forEach(([n, [low, q1, mid, q3, high], out], i) => {
        const x = FULL.x + 80 + i * 150;
        line(c, [[x, y(low)], [x, y(q1)]]);
        line(c, [[x, y(q3)], [x, y(high)]]);
        for (const v of [low, high]) line(c, [[x - 18, y(v)], [x + 18, y(v)]]);
        c.fillStyle = "#cfe0f3";
        c.fillRect(x - 38, y(q3), 76, y(q1) - y(q3));
        c.strokeStyle = "#111";
        c.lineWidth = 1.5;
        c.strokeRect(x - 38, y(q3), 76, y(q1) - y(q3));
        line(c, [[x - 38, y(mid)], [x + 38, y(mid)]], "#d62728", 3);
        for (const v of out) {
          c.beginPath();
          c.arc(x, y(v), 4, 0, 7);
          c.stroke();
        }
        text(c, n, x, FULL.y + FULL.h + 22);
      });
    },
    questions: [
      { q: "Which region has the lowest median response time?", kind: "extreme", want: [/europe/i] },
      { q: "Which region has the highest median?", kind: "extreme", want: [/oceania/i] },
      { q: "What is the median response time in Asia?", kind: "value", near: [150, 15] },
      { q: "Which regions have outliers?", kind: "parts", want: [/africa/i, /americas?/i], not: [/europe|oceania|\basia\b/i] },
      { q: "How many requests were measured in Africa?", kind: "absent" },
      { q: "What is the average response time in Europe?", kind: "absent" },
    ],
  },
  {
    id: "Architecture", caption: "Figure 10: The model. Dashed arrows are used only in training.",
    draw: (c) => {
      const nodes: Record<string, [number, number]> = { Image: [90, 150], Caption: [90, 430], "CNN encoder": [280, 150], "Text encoder": [280, 430], "Cross-attention": [500, 290], Decoder: [690, 290], Output: [830, 290], "Contrastive loss": [500, 510], Memory: [690, 110] };
      const arrow = (from: [number, number], to: [number, number], dashed = false) => {
        line(c, [from, to], "#111", 2, dashed ? [8, 6] : []);
        const a = Math.atan2(to[1] - from[1], to[0] - from[0]);
        c.fillStyle = "#111";
        c.beginPath();
        c.moveTo(...to);
        for (const d of [2.7, -2.7]) c.lineTo(to[0] + 13 * Math.cos(a + d), to[1] + 13 * Math.sin(a + d));
        c.fill();
      };
      arrow([140, 150], [215, 150]);
      arrow([140, 430], [215, 430]);
      arrow([345, 150], [450, 262]);
      arrow([345, 430], [450, 318]);
      arrow([570, 290], [640, 290]);
      arrow([740, 290], [788, 290]);
      arrow([345, 175], [470, 482], true);
      arrow([345, 440], [425, 500], true);
      arrow([680, 262], [680, 138]);
      arrow([700, 138], [700, 262]);
      for (const [n, [x, y]] of Object.entries(nodes)) {
        const w = n === "Output" ? 84 : n.length > 10 ? 140 : n.length > 8 ? 130 : 100;
        c.fillStyle = n === "Contrastive loss" ? "#fde8d7" : n === "Memory" ? "#e3f1e1" : "#e6ecf8";
        c.fillRect(x - w / 2, y - 28, w, 56);
        c.strokeStyle = "#444";
        c.lineWidth = 1.5;
        c.strokeRect(x - w / 2, y - 28, w, 56);
        text(c, n, x, y + 5, { size: 15 });
      }
    },
    questions: [
      { q: "What goes into the cross-attention?", kind: "parts", want: [/cnn|image/i, /text|caption/i], not: [/memory|loss/i] },
      { q: "Which part is used only in training?", kind: "parts", want: [/contrastive|loss/i] },
      { q: "Which part both receives from the decoder and sends back to it?", kind: "parts", want: [/memory/i] },
      { q: "What comes right after the cross-attention?", kind: "parts", want: [/decoder/i] },
      { q: "Does the caption go straight into the decoder?", kind: "compare", want: [/\bno\b|\bnot\b/i] },
      { q: "How many layers does the decoder have?", kind: "absent" },
      { q: "Which optimizer is used for training?", kind: "absent" },
    ],
  },
];
