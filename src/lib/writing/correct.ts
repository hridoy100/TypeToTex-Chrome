// Asking a model to correct a piece of text, for the app and for the panel on Overleaf.
import type { Model } from "../ai/models";
import { hide, reveal, startsSentence, systemFor, tidy, touchesComment, wordEdits, type Edit, type Mode, type Piece } from "./writing";

/** One piece corrected, trying once more when the answer broke the rules. If it still does, only what's sure is corrected. */
export async function correct(model: Pick<Model, "chat">, source: string, piece: Piece, mode: Mode, signal: AbortSignal): Promise<{ edits: Edit[]; problem: string }> {
  const starts = startsSentence(source, piece.from);
  const asked = hide(source.slice(piece.from, piece.to).replace(/\s+/g, (s) => (s.includes("\n") ? "\n" : " ")));
  const edits = (text: string) => wordEdits(source, piece, text).filter((e) => !touchesComment(source, e));
  let refused = "";
  let again = "";
  for (const temperature of [0, 0.3]) {
    const reply = await model.chat({ system: systemFor(mode, asked) + again, user: asked.text, temperature, exact: true, maxTokens: Math.ceil(asked.text.length / 2.2) + 60, signal });
    if (signal.aborted) return { edits: [], problem: "" };
    const { text, problem } = reveal(reply, asked, mode, starts);
    if (text !== null) return { edits: edits(text), problem: "" };
    refused = problem;
    again = `\nA first answer was refused because ${problem}. Keep all of that exactly as it is given.`;
  }
  const sure = tidy(asked.text, starts).replace(/\[\[(\d+)\]\]/g, (_, n: string) => asked.marks[Number(n) - 1]);
  return { edits: edits(sure), problem: refused };
}
