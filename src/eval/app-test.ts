// The real app with a project folder in the browser's private storage (OPFS),
// for trying a build where there's no folder picker (`npm run eval`, then
// /app-test.html). Add ?reset to start from the sample document again.
import { CASES } from "./cases";

const SAMPLE = String.raw`\documentclass{article}
\begin{document}
\section{Introduction}
The energy is E = mc^2 for a body at rest.

\begin{itemize}
  \item First point
\end{enumerate}

Text with \textbf{bold words in it.

\end{document}
`;

async function folder(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  const reset = new URLSearchParams(location.search).has("reset");
  if (reset) await root.removeEntry("app-test", { recursive: true }).catch(() => {});
  const dir = await root.getDirectoryHandle("app-test", { create: true });
  const has = await dir.getFileHandle("main.tex").then(() => true, () => false);
  if (!has) {
    const w = await (await dir.getFileHandle("main.tex", { create: true })).createWritable();
    await w.write(SAMPLE);
    await w.close();
  }
  return dir;
}

Object.assign(window, { showDirectoryPicker: folder, showOpenFilePicker: async () => [], __cases: CASES });
await import("../main");
