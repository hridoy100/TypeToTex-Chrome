// Pictures with known answers, typeset by the real TeX engine, and sentences with mistakes.
const r = String.raw;

/** Tables as rows of cells; `span` cells are [text, columns] or [text, columns, rows]. */
export type Spec = Array<Array<string | [string, number] | [string, number, number]>>;
export interface TableCase { id: string; head: number; rows: Spec; lines?: boolean }

export const TABLES: TableCase[] = [
  { id: "small", head: 1, rows: [["Method", "Accuracy", "Latency"], ["FIFO", "0.81", "12.4"], ["Priority", "0.87", "9.6"], ["Ours", "0.93", "7.1"]] },
  { id: "decimals", head: 1, rows: [["Load", "Mean", "P95", "P99", "Max"], ["10", "1.204", "2.871", "3.960", "7.118"], ["30", "1.377", "3.018", "4.426", "8.903"], ["50", "1.689", "3.886", "5.091", "11.647"], ["70", "2.310", "5.838", "8.383", "19.056"], ["90", "4.965", "13.609", "21.770", "68.331"]] },
  { id: "joined-title", head: 2, rows: [["", ["Accuracy", 2], ["Latency (ms)", 2]], ["Model", "2023", "2024", "2023", "2024"], ["Small", "71.2", "74.8", "3.1", "2.9"], ["Base", "78.5", "81.3", "6.4", "5.8"], ["Large", "82.9", "85.6", "14.7", "13.2"]] },
  { id: "joined-rows", head: 1, rows: [["Set", "Method", "F1"], [["Train", 1, 2], "FIFO", "0.62"], ["Ours", "0.79"], [["Test", 1, 2], "FIFO", "0.58"], ["Ours", "0.74"]] },
  { id: "plus-minus", head: 1, rows: [["Model", "MNIST", "CIFAR"], ["CNN", r`99.1 $\pm$ 0.1`, r`84.6 $\pm$ 0.7`], ["ResNet", r`99.4 $\pm$ 0.2`, r`93.8 $\pm$ 0.3`], ["ViT", r`98.9 $\pm$ 0.4`, r`95.2 $\pm$ 0.5`]] },
  { id: "empty-cells", head: 1, rows: [["Task", "A", "B", "C"], ["Parse", "12", "", "15"], ["Plan", "", "8", ""], ["Run", "31", "27", "44"]] },
  { id: "words", head: 1, rows: [["Symbol", "Meaning", "Unit"], ["Queue", "Frames waiting to be sent", "frames"], ["Delay", "Time from arrival to departure", "ms"], ["Jitter", "Variation of the delay", "ms"]] },
  { id: "grid", head: 1, lines: true, rows: [["ID", "Start", "End", "Status"], ["A17", "08:05", "09:40", "Done"], ["B03", "10:15", "11:55", "Late"], ["C28", "13:20", "14:10", "Done"]] },
  { id: "signs", head: 1, rows: [["Change", "Cost", "Gain"], ["Cache", r`$-$12\%`, r`+3.5\%`], ["Batch", r`+7\%`, r`+18.2\%`], ["Prune", r`$-$31\%`, r`$-$0.9\%`]] },
  { id: "long", head: 1, rows: [["City", "2019", "2020", "2021", "2022"], ...[["Dhaka", 8906, 9190, 9485, 9790], ["Lagos", 13904, 14368, 14862, 15388], ["Lima", 10555, 10719, 10883, 11045], ["Madrid", 6559, 6618, 6669, 6714], ["Nairobi", 4556, 4735, 4922, 5119], ["Osaka", 19223, 19165, 19111, 19060], ["Paris", 10958, 11017, 11079, 11142], ["Quito", 1848, 1874, 1901, 1928], ["Riga", 634, 631, 628, 626], ["Seoul", 9962, 9963, 9968, 9976]].map((x) => x.map(String))] },
];

export const EQUATIONS: Array<{ id: string; latex: string }> = [
  { id: "energy", latex: r`E = mc^2` },
  { id: "quadratic", latex: r`x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}` },
  { id: "sum", latex: r`\sum_{i=1}^{n} i^2 = \frac{n(n+1)(2n+1)}{6}` },
  { id: "gauss", latex: r`\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}` },
  { id: "softmax", latex: r`\sigma(z)_i = \frac{e^{z_i}}{\sum_{j=1}^{K} e^{z_j}}` },
  { id: "loss", latex: r`\mathcal{L} = -\frac{1}{N}\sum_{i=1}^{N} y_i \log \hat{y}_i` },
  { id: "attention", latex: r`\mathrm{Attention}(Q, K, V) = \mathrm{softmax}\left(\frac{QK^{\top}}{\sqrt{d_k}}\right) V` },
  { id: "bayes", latex: r`P(A \mid B) = \frac{P(B \mid A)\, P(A)}{P(B)}` },
  { id: "matrix", latex: r`A = \begin{pmatrix} a_{11} & a_{12} \\ a_{21} & a_{22} \end{pmatrix}` },
  { id: "delay", latex: r`D_i \leq \left\lceil \frac{R_i}{T_k} \right\rceil C_k + \max_{j \in \mathrm{lp}(i)} C_j` },
  { id: "norm", latex: r`\| \nabla f(x) - \nabla f(y) \|_2 \leq L \| x - y \|_2` },
  { id: "lines", latex: r`\begin{aligned} a &= b + c \\ d &= 2e - f \end{aligned}` },
];

/** Text with mistakes; every pattern in `want` has to match the corrected text, and none in `no`. */
export const GRAMMAR: Array<{ id: string; text: string; want: RegExp[]; no?: RegExp[] }> = [
  { id: "agreement", text: r`The results shows that our method reduce latency by 40\%~\cite{a}.`, want: [/results show that/, /reduces latency/] },
  { id: "article", text: "We propose new scheduler for the wireless networks that is based on a idea from queueing theory.", want: [/propose a new scheduler/, /an idea/] },
  { id: "spelling", text: "The algoritm recieves a frame and seperates the header from the payload.", want: [/algorithm receives/, /separates/] },
  { id: "tense", text: "In the first experiment we have measure the delay and then we compares it with the bound.", want: [/measured the delay/, /compared? it/] },
  { id: "already-right", text: r`Frame preemption lowers the worst-case delay of express traffic, as Theorem~\ref{thm:bound} shows.`, want: [/^Frame preemption lowers the worst-case delay of express traffic, as Theorem~\\ref\{thm:bound\} shows\.$/] },
  { id: "math", text: r`If $x_1$ are greater than $y$, then the queue grow without bound.`, want: [/\$x_1\$ is greater/, /queue grows/] },
  { id: "plural", text: r`Each of the switch have \emph{two} port and three queue.`, want: [/switch(?:es)? has/, /\\emph\{two\} ports/, /three queues/] },
  { id: "its", text: "The network looses packets when it's buffer is full, which effect the throughput.", want: [/loses packets/, /its buffer/, /affects/] },
];

export const SUGGEST = [
  "\\section{Introduction}\nTime-sensitive networks carry control traffic with strict deadlines. In this paper, we ",
  "We evaluate our scheduler on three topologies. The results show that ",
  "Frame preemption lets express frames interrupt preemptable ones. As a result, the worst-case delay ",
];
