import type { Transaction } from "@codemirror/state";
import { findTrigger } from "./completion";

type InsertSound = "citation" | "equation";

const mathEnvironment = /\\begin\{(?:equation|align|alignat|gather|multline|displaymath|math|eqnarray)\*?\}$/;

// Check only the changed text and its immediate context. An edit inside an
// existing equation or citation should not keep replaying its opening sound.
export function insertionSound(tr: Transaction): InsertSound | null {
  if (!tr.isUserEvent("input") || tr.isUserEvent("input.paste")) return null;
  let cue: InsertSound | null = null;
  tr.changes.iterChanges((from, _to, start, end) => {
    if (cue || start === end) return;
    const inserted = tr.newDoc.sliceString(start, Math.min(end, start + 160));
    const before = tr.startState.sliceDoc(Math.max(0, from - 160), from);
    const text = before + inserted;
    // CodeMirror may already have inserted the matching brace.
    const closed = !text.endsWith("}") && tr.newDoc.sliceString(end, end + 1) === "}" ? text + "}" : text;
    const brace = inserted.indexOf("{");
    if (brace >= 0 && findTrigger(before + inserted.slice(0, brace + 1))?.kind === "citation") {
      cue = "citation";
    } else if (tr.isUserEvent("input.complete") && findTrigger(before)?.kind === "citation") {
      cue = "citation";
    } else if (tr.isUserEvent("input.format") && inserted === "$") {
      cue = "equation";
    } else if (mathEnvironment.test(closed) || /\\(?:\[\]?|\(\)?)$/.test(text) || /(?:^|[^\\$])\$\$$/.test(text)) {
      cue = "equation";
    }
  });
  return cue;
}
