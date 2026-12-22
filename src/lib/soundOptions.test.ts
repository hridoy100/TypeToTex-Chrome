import { describe, expect, it } from "vitest";
import { COMPILE_SOUNDS, EDITOR_SOUNDS, LATEX_SOUNDS, WORD_SOUNDS, TONES, wordSound, enabled, loadSoundEvents, toggleSound, toneFor } from "./soundOptions";

describe("sound preferences", () => {
  const optional = [...EDITOR_SOUNDS, ...LATEX_SOUNDS, ...WORD_SOUNDS, ["goal", "Word goal"]] as const;
  const prior = {
    soundTyping: true, soundSuccess: true, soundError: false, soundMilestones: true,
    soundEvents: loadSoundEvents(undefined, true),
  };

  it("keeps the old recovery chime and leaves new events off", () => {
    for (const event of ["typing", "success", "fixed", "milestone"] as const) expect(enabled(prior, event)).toBe(true);
    expect(enabled(prior, "error")).toBe(false);
    expect(enabled(prior, "start")).toBe(false);
    for (const [event] of optional) expect(enabled(prior, event)).toBe(false);
    expect(loadSoundEvents({}, false).fixed).toBe(false);
    expect(loadSoundEvents({ fixed: false }, true).fixed).toBe(false);
    expect(loadSoundEvents({ fixed: true }, false).fixed).toBe(true);
  });

  it("changes one event without changing any others", () => {
    const events = ["typing", "milestone", ...COMPILE_SOUNDS.map(([id]) => id), ...optional.map(([id]) => id)] as const;
    for (const event of events) {
      const next = { ...prior, ...toggleSound(prior, event, !enabled(prior, event)) };
      for (const id of events) {
        expect(enabled(next, id)).toBe(id === event ? !enabled(prior, id) : enabled(prior, id));
      }
    }
  });

  it("uses original tones unless explicitly changed, with no original start cue", () => {
    for (const [event] of COMPILE_SOUNDS) {
      const fallback = event === "start" ? "wood" : "original";
      expect(toneFor({}, event)).toBe(fallback);
      expect(toneFor({ [event]: "original" }, event)).toBe(fallback);
      expect(toneFor({ [event]: "unrecognized" }, event)).toBe(fallback);
      for (const [tone] of TONES.slice(1)) expect(toneFor({ [event]: tone }, event)).toBe(tone);
    }
  });

  it("keeps every 100 words by default and only plays one enabled cue per milestone", () => {
    const settings = { ...prior, soundWordGoal: 1000 };
    expect(wordSound(settings, 99)).toBeNull();
    for (const count of [100, 500, 1000, 5000]) expect(wordSound(settings, count)).toBe("milestone");
    for (const [event, , count] of WORD_SOUNDS) {
      settings.soundEvents[event] = true;
      expect(wordSound(settings, count)).toBe(event);
    }
    settings.soundEvents.goal = true;
    expect(wordSound(settings, 1000)).toBe("goal");
    settings.soundWordGoal = 725;
    settings.soundMilestones = false;
    expect(wordSound(settings, 725)).toBe("goal");
    expect(wordSound(settings, 1000)).toBe("thousand");
    expect(wordSound(settings, 1100)).toBeNull();
  });

  it("bundles all 18 original event recordings and all 15 new choices", () => {
    const assets = import.meta.glob("/public/sounds/events/*.wav", { query: "?url" });
    const files = [
      "hundred",
      ...optional.map(([event]) => event),
      ...COMPILE_SOUNDS.flatMap(([event]) => TONES.slice(1).map(([tone]) => `${tone}-${event === "success" ? "done" : event}`)),
    ];
    expect(files).toHaveLength(33);
    for (const file of files) expect(assets).toHaveProperty([`/public/sounds/events/${file}.wav`]);
  });
});
