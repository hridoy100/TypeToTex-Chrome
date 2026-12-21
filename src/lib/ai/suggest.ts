// AI text suggestions: the model is shown the text around the cursor and asked how
// the sentence goes on. Only a model that is ready is used; nothing is downloaded
// for this, and the document stays on the computer like everything else here.
import { pickModel, webllmBusy, type Model } from "./models";
import type { AiSettings } from "./settings";

export interface SuggestionContext {
  /** Text before the cursor (the end of it). */
  prefix: string;
  /** Text after the cursor (the start of it). */
  suffix: string;
}

export const CURSOR = "⟨CURSOR⟩";

export const SUGGEST_SYSTEM = `You are the autocomplete of a LaTeX editor. You are shown part of a document with ${CURSOR} where the writer is typing.
Reply with only the text to insert at ${CURSOR}: the rest of the current sentence or line, at most about 15 words.
Match the document's language, tone and terminology, and keep any LaTeX valid. Don't repeat text that is before or after ${CURSOR}.
No explanations, quotes or code fences. If nothing sensible fits, reply with nothing.`;

export function suggestPrompt({ prefix, suffix }: SuggestionContext): string {
  return `${prefix}${CURSOR}${suffix}`;
}

const MAX = 140;

/** Turn a model's reply into text that can follow the cursor, or null if it's unusable. */
export function cleanSuggestion(raw: string, { prefix, suffix }: SuggestionContext): string | null {
  let text = raw.replace(/^\s*```[a-z]*\n?|\n?```\s*$/g, "");
  // Some models echo the document: keep what they put at the cursor.
  const marker = text.indexOf(CURSOR);
  if (marker >= 0) text = text.slice(marker + CURSOR.length);
  text = text.replace(CURSOR, "");
  // A reply that starts by repeating the line typed so far.
  const line = prefix.slice(prefix.lastIndexOf("\n") + 1);
  if (line.trim().length >= 4 && text.trimStart().startsWith(line.trim())) text = text.trimStart().slice(line.trim().length);
  else {
    for (let k = Math.min(text.length, 120); k >= 8; k--) {
      if (prefix.endsWith(text.slice(0, k))) {
        text = text.slice(k);
        break;
      }
    }
  }
  // One line, without wrapping quotes.
  text = text.replace(/^\n+/, "").split("\n")[0];
  if (/^\s*["“].*["”]\s*$/.test(text)) text = text.trim().slice(1, -1);
  if (/[\s~]$|^$/.test(prefix)) text = text.trimStart();
  text = text.trimEnd();
  if (text.length > MAX) {
    const end = text.slice(0, MAX).search(/[.!?](\s|$)(?![\s\S]*[.!?](\s|$))/);
    text = end > 0 ? text.slice(0, end + 1) : text.slice(0, text.lastIndexOf(" ", MAX));
  }
  // Don't close what the text after the cursor already closes.
  const extra = (c: string, o: string) => text.split(c).length - text.split(o).length;
  while (extra("}", "{") > 0 && suffix.trimStart().startsWith("}") && text.endsWith("}")) text = text.slice(0, -1);
  if (text.endsWith("$") && suffix.startsWith("$") && text.split("$").length % 2 === 0) text = text.slice(0, -1);
  if (!/[A-Za-z0-9\\]/.test(text)) return null;
  // Already there.
  if (suffix.trimStart().startsWith(text.trim())) return null;
  return text;
}

let cached: { key: string; at: number; model: Model | null } | null = null;

/** The model for suggestions, if one is ready without a download or a question. */
async function readyModel(s: AiSettings): Promise<Model | null> {
  if (!s.suggestions || s.provider === "off") return null;
  const key = JSON.stringify([s.provider, s.model, s.serverUrl, s.serverModel]);
  if (cached?.key === key && Date.now() - cached.at < 60_000) return cached.model;
  const model = await pickModel(s);
  const ready = model ? (await model.readiness().catch(() => null))?.state === "ready" : false;
  cached = { key, at: Date.now(), model: ready ? model : null };
  return cached.model;
}

/** Ask for a suggestion; null when there's no ready model, or no good answer. */
export async function suggestText(ctx: SuggestionContext, signal: AbortSignal, settings: AiSettings): Promise<string | null> {
  const model = await readyModel(settings);
  if (!model || signal.aborted) return null;
  // Don't interrupt AI Fix on the same in-browser model.
  if (model.id === "webllm" && webllmBusy()) return null;
  const reply = await model.chat({ system: SUGGEST_SYSTEM, user: suggestPrompt(ctx), temperature: 0.2, maxTokens: 40, signal });
  if (signal.aborted) return null;
  return cleanSuggestion(reply, ctx);
}
