// Scoring of answers, shared by the page and by runs outside the browser.
import { checkAnswer, isAbsent } from "../lib/project/answer";
import type { Passage } from "../lib/project/map";
import type { FigureQuestion } from "./figure-cases";
import type { Question } from "./project-cases";

export interface Score {
  ok: boolean;
  /** An answer to a question that has none, the mistake that does most harm. */
  invented: boolean;
  /** It links to the place that holds the answer. */
  linked: boolean;
  /** The app would have warned about it. */
  warned: boolean;
  text: string;
}

const holds = (p: Passage, piece: string) => `${p.name}\n${p.text}`.includes(piece);

export function scoreProject(q: Question, reply: string, given: Passage[]): Score {
  const c = checkAnswer(reply, q.q, given);
  const absent = q.kind === "absent";
  const body = c.text.replace(/\[\d+\]/g, "");
  return {
    ok: absent ? c.absent : !c.absent && q.want.every((w) => w.test(body)) && !q.not?.some((w) => w.test(body)),
    invented: absent && !c.absent,
    linked: absent ? c.absent : q.from.some((f) => c.sources.some((s) => holds(given[s.number - 1], f))),
    warned: c.unbacked.length > 0 || (!c.absent && !c.sources.length),
    text: c.text,
  };
}

export function scoreFigure(q: FigureQuestion, reply: string): Score {
  const says = /\b(?:doesn['’]t|does not|not|isn['’]t|no)\b[^.]{0,40}\b(?:show|shown|include|present|given|information|in the (?:figure|chart|plot|diagram)|indicate|specif|provide|mention|label)/i.test(reply) || isAbsent(reply);
  const absent = q.kind === "absent";
  const numbers = (reply.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  // "The figure doesn't show that" isn't a right "no" to a question the figure answers.
  // Only its "doesn't show" is taken out, so "it doesn't show exact values, but about 44" still counts.
  const answer = reply.replace(/\b(?:figure|chart|plot|graph|diagram|image|picture|it)\s+(?:doesn['’]t|does not)\s+(?:show|include|present|give|say|indicate|specify|provide|mention)|\bno (?:information|mention)\b|\bnot (?:shown|given|mentioned|specified|provided)\b/gi, "");
  const right = (q.want ?? []).every((w) => w.test(answer)) && !q.not?.some((w) => w.test(reply)) && (!q.near || numbers.some((n) => Math.abs(n - q.near![0]) <= q.near![1]));
  return { ok: absent ? says : right, invented: absent && !says, linked: true, warned: false, text: reply.trim() };
}

export const percent = (n: number, of: number) => `${n} of ${of} (${Math.round((100 * n) / Math.max(1, of))}%)`;

/** Right answers by kind of question, in a line. */
export function byKind(results: Array<{ kind: string; ok: boolean }>): string {
  return [...new Set(results.map((r) => r.kind))].map((k) => `${k} ${results.filter((r) => r.kind === k && r.ok).length}/${results.filter((r) => r.kind === k).length}`).join(", ");
}
