// What a screen reader says as AI Fix or Describe goes on: the steps worth knowing, then the
// whole proposal once it's there, since the panel's colours and spinner say nothing.
import type { Diagnostic } from "../api";
import type { FixState } from "./assistant.svelte";
import type { Verdict } from "./fix";

/** What TeX said about a proposal, in words: shown above it and read out. */
export function verdictText(v: Verdict, describing: boolean): string {
  const first: Diagnostic | undefined = v.kind === "fixed" ? undefined : v.errors[0];
  if (describing) {
    if (v.kind === "failed") return `Not confirmed: with it, TeX reports ${first ? `"${first.message}"${first.line ? ` at line ${first.line}` : ""}` : "a problem"}.`;
    if (v.kind === "partial") return `The document then reports: ${first?.message}`;
    return "Drafted by the model: read it over before applying, since you know the figure best.";
  }
  if (v.kind === "fixed") return "Checked: with this change the error is gone.";
  if (v.kind === "partial") return `This removes the error, but TeX then reports: ${first?.message}`;
  return "Not confirmed: TeX still reports this error with the change.";
}

/** The words for where `s` is now, or null when there's nothing new worth hearing. `name` is AI Fix or Quick Fix. */
export function announcement(s: FixState, describing: boolean, name: string): string | null {
  switch (s.phase) {
    case "starting": return describing ? "Looking at the figure." : "Looking for a fix.";
    case "preparing": return `Loading ${s.modelName}.`;
    case "thinking":
    case "checking": return null;
    case "needs-download": return `${describing ? "Describing figures" : name} needs a one-time download of ${s.modelName}, ${s.downloadSize}. Choose whether to download it.`;
    case "needs-permission": return "Chrome needs your permission to reach the model server on this computer.";
    case "unavailable":
    case "failed": return `${describing ? "No description" : "No fix"}: ${s.message}`;
    case "done": {
      if (!s.proposal || !s.verdict) return null;
      return [describing ? "Description ready." : "Fix ready.", s.proposal.explanation, verdictText(s.verdict, describing), s.note].filter(Boolean).join(" ");
    }
  }
}
