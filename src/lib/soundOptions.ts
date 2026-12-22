import type { Settings } from "./api";

export const EDITOR_SOUNDS = [
  ["save", "Save"],
  ["complete", "Autocomplete accepted"],
  ["undo", "Undo"],
  ["redo", "Redo"],
  ["paper", "PDF refreshed"],
  ["sync", "Source and PDF sync"],
  ["open", "Open project"],
  ["switch", "Switch tab"],
  ["close", "Close tab"],
  ["copy", "Copy"],
  ["paste", "Paste"],
  ["match", "Find match"],
  ["empty", "No search results"],
] as const;

export const LATEX_SOUNDS = [
  ["citation", "Insert citation"],
  ["equation", "Insert equation"],
  ["export", "Export PDF"],
] as const;

export const WORD_SOUNDS = [
  ["five-hundred", "500 words", 500],
  ["thousand", "1,000 words", 1000],
  ["five-thousand", "5,000 words", 5000],
] as const;

export const COMPILE_SOUNDS = [
  ["start", "Compile started"],
  ["success", "Successful compile"],
  ["error", "Compile errors"],
  ["fixed", "Errors fixed"],
] as const;

export const TONES = [
  ["original", "Original"],
  ["wood", "Wood"],
  ["glass", "Glass"],
  ["felt", "Felt piano"],
] as const;

type EditorSound = typeof EDITOR_SOUNDS[number][0] | typeof LATEX_SOUNDS[number][0];
type WordSound = typeof WORD_SOUNDS[number][0] | "goal";
export type CompileSound = typeof COMPILE_SOUNDS[number][0];
export type Tone = typeof TONES[number][0];
export type SoundEvent = EditorSound | WordSound | CompileSound | "typing" | "milestone";

export type SoundEvents = Partial<Record<EditorSound | WordSound | "start" | "fixed", boolean>>;
export type SoundTones = Partial<Record<CompileSound, Tone>> & { milestone?: "original" | "hundred" };

const legacyKeys = {
  typing: "soundTyping",
  success: "soundSuccess",
  error: "soundError",
  milestone: "soundMilestones",
} as const;

type Preferences = Pick<Settings, typeof legacyKeys[keyof typeof legacyKeys] | "soundEvents">;

function usesLegacyKey(event: SoundEvent): event is keyof typeof legacyKeys {
  return event in legacyKeys;
}

// Before there was an independent switch, successful compiles included the recovery chime.
export function loadSoundEvents(events: SoundEvents | undefined, success: boolean): SoundEvents {
  return { ...events, fixed: events?.fixed ?? success };
}

export function enabled(s: Preferences, event: SoundEvent): boolean {
  if (usesLegacyKey(event)) return s[legacyKeys[event]];
  return s.soundEvents[event] === true;
}

export function toggleSound(s: Preferences, event: SoundEvent, on: boolean): Partial<Settings> {
  if (usesLegacyKey(event)) return { [legacyKeys[event]]: on };
  return { soundEvents: { ...s.soundEvents, [event]: on } };
}

export function toneFor(tones: SoundTones, event: CompileSound): Tone {
  const selected = tones[event];
  if (selected && TONES.some(([id]) => id === selected && id !== "original")) return selected;
  return event === "start" ? "wood" : "original";
}

// A personal goal takes precedence when multiple milestones coincide.
export function wordSound(s: Preferences & { soundWordGoal: number }, words: number): WordSound | "milestone" | null {
  if (words === s.soundWordGoal && enabled(s, "goal")) return "goal";
  for (const [id, , count] of WORD_SOUNDS) {
    if (words === count && enabled(s, id)) return id;
  }
  return words > 0 && words % 100 === 0 && enabled(s, "milestone") ? "milestone" : null;
}

export function isCompileSound(event: SoundEvent): event is CompileSound {
  return COMPILE_SOUNDS.some(([id]) => id === event);
}
