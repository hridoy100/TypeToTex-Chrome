// Messages between the editor and the TeX worker.
import type { Engine } from "../../api";

/** TeX package sets bundled with the extension, in the order they load. */
export const PACKAGES = [
  "texlive-basic",
  "ubuntu-texlive-latex-base",
  "ubuntu-texlive-latex-recommended",
  "ubuntu-texlive-fonts-recommended",
  "ubuntu-texlive-science",
];

export interface JobFile {
  path: string;
  contents: string | Uint8Array;
}

export interface CompileJob {
  engine: Engine;
  /** live: one pass, with the preamble loaded from a snapshot when it can be. */
  mode: "full" | "fast" | "draft" | "part" | "live";
  /** Job name: output files are <stem>.pdf, <stem>.log, … */
  stem: string;
  /** What TeX is given to read: a file name, or TeX code for draft builds. */
  entry: string;
  /** Project files, relative to the project folder. */
  files: JobFile[];
  /** Empty folders to create (so \include can write .aux files into them). */
  dirs: string[];
  /** .aux/.bbl files from the previous build, for Fast and part builds. */
  carry: JobFile[];
  /** The project is still there from the last job: `files` are only those that changed. */
  keep?: boolean;
}

export interface CompileResult {
  /** Live builds: references, citations or the contents list moved, so one more run would settle them. */
  rerun?: boolean;
  exitCode: number;
  pdf: Uint8Array | null;
  synctex: Uint8Array | null;
  log: string;
  console: string;
  carry: JobFile[];
  /** Where the project sat inside the engine, to make log paths relative. */
  projectDir: string;
  durationMs: number;
}

export type WorkerReply =
  | { type: "ready" }
  | { type: "result"; id: number; result: CompileResult }
  | { type: "error"; id: number; message: string };
