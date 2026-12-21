// Broken documents for measuring AI Fix (ai-eval.html). Each has one kind of
// mistake people make; the first error TeX reports is the one AI Fix gets.
export interface EvalCase {
  id: string;
  /** The mistake, in a few words. */
  note: string;
  source: string;
}

// lmodern: the browser's TeX lacks the default fonts lists need (a built-in
// rule handles that, measured by the "fonts" case), so the others measure the model.
const doc = (body: string, preamble = "\\usepackage{lmodern}\n") => String.raw`\documentclass{article}
${preamble}\begin{document}
\section{Introduction}
This short note describes the method and the results.

${body}

The rest of the document is fine.
\end{document}
`;

export const CASES: EvalCase[] = [
  { id: "math-caret", note: "math outside $", source: doc(String.raw`The energy is E = mc^2 for a body at rest.`) },
  { id: "math-greek", note: "Greek letters outside math", source: doc(String.raw`The angles \alpha and \beta add up to ninety degrees.`) },
  { id: "underscore", note: "underscore in text", source: doc(String.raw`The results are stored in the file data_final.csv for later use.`) },
  { id: "ampersand", note: "unescaped &", source: doc(String.raw`This work was done by Smith & Jones in 2020.`) },
  { id: "hash", note: "unescaped #", source: doc(String.raw`We ranked the method #1 among all of them.`) },
  { id: "percent-brace", note: "% comments out a closing brace", source: doc(String.raw`The accuracy rose by \textbf{12%} on the test set.`) },
  { id: "env-mismatch", note: "itemize ended by enumerate", source: doc(String.raw`\begin{itemize}
  \item First point
  \item Second point
\end{enumerate}`) },
  { id: "env-typo", note: "misspelled environment", source: doc(String.raw`\begin{itemze}
  \item First point
\end{itemze}`) },
  { id: "begin-typo", note: "misspelled \\begin", source: doc(String.raw`\beign{center}
Centred text.
\end{center}`) },
  { id: "command-typo", note: "misspelled command", source: doc(String.raw`This is \textbff{very} important.`) },
  { id: "emph-typo", note: "misspelled \\emph", source: doc(String.raw`This is \emhp{really} new.`) },
  { id: "unclosed-brace", note: "missing } in \\textbf", source: doc(String.raw`Text with \textbf{bold words in it.`) },
  { id: "extra-brace", note: "extra }", source: doc(String.raw`This sentence has \emph{one} extra} brace.`) },
  { id: "unclosed-env", note: "environment never closed", source: doc(String.raw`\begin{itemize}
  \item First point
  \item Second point`) },
  { id: "lonely-item", note: "\\item outside a list", source: doc(String.raw`\item A point without a list.`) },
  { id: "table-columns", note: "extra column in tabular", source: doc(String.raw`\begin{tabular}{ll}
a & b & c \\
d & e \\
\end{tabular}`) },
  { id: "frac-brace", note: "missing } in \\frac", source: doc(String.raw`The ratio is $\frac{1}{2$ in all cases.`) },
  { id: "left-right", note: "\\left without \\right", source: doc(String.raw`We write $\left( x + y$ for the sum.`) },
  { id: "double-subscript", note: "double subscript", source: doc(String.raw`The term $x_1_2$ is small.`) },
  { id: "unclosed-math", note: "missing closing $", source: doc(String.raw`The value $x + y is positive.

Another paragraph.`) },
  { id: "no-line-to-end", note: "\\\\ with no line to end", source: doc(String.raw`\\ This line starts with a line break.`) },
  { id: "caption-outside", note: "\\caption outside a float", source: doc(String.raw`\caption{A lonely caption}`) },
  { id: "missing-item", note: "list without \\item", source: doc(String.raw`\begin{enumerate}
  First point without an item.
\end{enumerate}`) },
  { id: "vspace-number", note: "missing unit in \\vspace", source: doc(String.raw`First part.\vspace{1}Second part.`) },
  { id: "package-graphicx", note: "graphicx not loaded", source: doc(String.raw`\rule{1cm}{1cm}\resizebox{2cm}{!}{x}`) },
  { id: "package-amsmath", note: "amsmath not loaded", source: doc(String.raw`\begin{align}
  a &= b
\end{align}`) },
  { id: "package-amssymb", note: "amssymb not loaded", source: doc(String.raw`The set $\mathbb{R}$ of real numbers.`) },
  { id: "fonts", note: "list without lmodern", source: doc(String.raw`\begin{itemize}
  \item A point
\end{itemize}`, "") },
  { id: "package-xcolor", note: "xcolor not loaded", source: doc(String.raw`This is \textcolor{red}{red}.`) },
  // Environments left open or never opened: TeX notices far from the mistake.
  { id: "no-end-figure-section", note: "figure without \end, then a section", source: doc(String.raw`\begin{figure}[tbp]
  \centering
  \rule{2cm}{1cm}
  \caption{\textbf{Taxonomy of the reviewed studies.} Each study is listed by
    first author and year.}
  \label{fig:taxonomy}

% ---------------------------------------------------------------------
\subsection{Admission Control}
A new stream needs a sequence of transmission windows.

\begin{figure}[!ht]
  \centering
  \rule{3cm}{1cm}
  \caption{Three levels of change.}
\end{figure}`) },
  { id: "no-end-figure-figure", note: "figure without \end, then a figure", source: doc(String.raw`\begin{figure}[h]
  \centering
  \rule{2cm}{1cm}
  \caption{First.}

As the figure shows, the method works.

\begin{figure}[h]
  \centering
  \rule{2cm}{1cm}
  \caption{Second.}
\end{figure}`) },
  { id: "no-end-itemize", note: "list without \end, then a section", source: doc(String.raw`\begin{itemize}
  \item First point,
  which goes on.

  \item Second point.

\subsection{Results}
The results follow.`) },
  { id: "no-end-nested", note: "inner list without \end", source: doc(String.raw`\begin{enumerate}
  \item Outer point
  \begin{itemize}
    \item Inner point
\end{enumerate}`) },
  { id: "no-end-center", note: "center without \end", source: doc(String.raw`\begin{center}
  \textbf{A centered title}

The next paragraph is not centered.`) },
  { id: "no-begin-figure", note: "figure without \begin", source: doc(String.raw`Some text before.

  \centering
  \rule{2cm}{1cm}
  \caption{A figure.}
\end{figure}`) },
];
