<script lang="ts">
  import { onDestroy } from "svelte";
  import { app } from "../store.svelte";
  import { KEYBOARDS, keyboardById } from "../keyboards";
  import { preview } from "../sounds";
  import {
    COMPILE_SOUNDS, EDITOR_SOUNDS, LATEX_SOUNDS, WORD_SOUNDS, TONES, enabled, toneFor, toggleSound,
    type CompileSound, type SoundEvent, type Tone,
  } from "../soundOptions";

  const settings = $derived(app.settings);

  let playing = $state<SoundEvent | null>(null);
  let stop: (() => void) | undefined;
  onDestroy(() => stop?.());

  function controlId(event: SoundEvent) {
    return "sound" + event[0].toUpperCase() + event.slice(1);
  }

  function listen(event: SoundEvent) {
    stop?.();
    playing = event;
    stop = preview(event, settings.soundTones, () => { playing = null; });
  }

  function toggle(event: SoundEvent, on: boolean) {
    void app.updateSettings(toggleSound(settings, event, on));
    if (on) listen(event);
    else if (event === playing) stop?.();
  }

  function setGoal(input: HTMLInputElement) {
    if (input.validity.valid) void app.updateSettings({ soundWordGoal: input.valueAsNumber });
    else input.value = String(settings.soundWordGoal);
  }

  function setTone(event: CompileSound, tone: Tone) {
    void app.updateSettings({ soundTones: { ...settings.soundTones, [event]: tone } });
    listen(event);
  }
</script>

{#snippet controls(event: SoundEvent, name: string, id: string)}
  <button class={["btn try", { playing: playing === event }]}
    aria-label="{playing === event ? 'Stop' : 'Play'} the {name.toLowerCase()} sound"
    title="{playing === event ? 'Stop' : 'Preview'} {name}"
    onclick={() => playing === event ? stop?.() : listen(event)}>
    <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
      {#if playing === event}<rect x="1.5" y="1.5" width="9" height="9" rx="1" />
      {:else}<path d="M2 1 11 6 2 11Z" />{/if}
    </svg>
  </button>
  <input {id} type="checkbox" checked={enabled(settings, event)} onchange={(e) => toggle(event, e.currentTarget.checked)} />
{/snippet}

<div class="volume">
  <label for="soundVolume">Volume</label>
  <output for="soundVolume">{Math.round(settings.soundVolume * 100)}%</output>
  <input id="soundVolume" type="range" min="0" max="1" step="0.05" value={settings.soundVolume}
    oninput={(e) => {
      if (!e.currentTarget.valueAsNumber) stop?.();
      void app.updateSettings({ soundVolume: e.currentTarget.valueAsNumber });
    }}
    onchange={() => listen("success")} />
</div>
<p>Use ▶ to preview and ■ to stop. Check the sounds you want to hear as you work.</p>

<h3>Writing</h3>
<div class="sound">
  <label for="soundTyping">Typing</label>
  <select id="soundKeyboard" aria-label="Keyboard" value={settings.soundKeyboard}
    onchange={(e) => { void app.updateSettings({ soundKeyboard: e.currentTarget.value }); listen("typing"); }}>
    {#each KEYBOARDS as kb (kb.id)}<option value={kb.id}>{kb.name}</option>{/each}
  </select>
  {@render controls("typing", "Typing", "soundTyping")}
  <small>{keyboardById(settings.soundKeyboard).detail}</small>
</div>
<h3>Word milestones</h3>
<div class="sound">
  <label for="soundMilestones">Every 100 words</label>
  <select aria-label="100-word sound" value={settings.soundTones.milestone === "hundred" ? "hundred" : "original"}
    onchange={(e) => {
      const milestone = e.currentTarget.value === "hundred" ? "hundred" : "original";
      void app.updateSettings({ soundTones: { ...settings.soundTones, milestone } });
      listen("milestone");
    }}>
    <option value="original">Original</option>
    <option value="hundred">Sparkle</option>
  </select>
  {@render controls("milestone", "Every 100 words", "soundMilestones")}
</div>
{#each WORD_SOUNDS as [event, name] (event)}
  {@render eventRow(event, name)}
{/each}
<div class="sound">
  <label for="soundGoal">Word goal</label>
  <input type="number" aria-label="Session word goal" min="1" max="4294967295" required
    value={settings.soundWordGoal} onchange={(e) => setGoal(e.currentTarget)} />
  {@render controls("goal", "Word goal", "soundGoal")}
</div>
<small>Words count per session. If milestones overlap, you’ll hear your goal or the largest enabled milestone.</small>

<h3>Compiling</h3>
{#each COMPILE_SOUNDS as [event, name] (event)}
  <div class="sound">
    <label for={controlId(event)}>{name}</label>
    <select aria-label="{name} tone" value={toneFor(settings.soundTones, event)}
      onchange={(e) => setTone(event, e.currentTarget.value as Tone)}>
      {#each TONES as [tone, label] (tone)}
        {#if event !== "start" || tone !== "original"}<option value={tone}>{label}</option>{/if}
      {/each}
    </select>
    {@render controls(event, name, controlId(event))}
  </div>
{/each}

{#snippet eventRow(event: SoundEvent, name: string)}
  <div class="sound">
    <label for={controlId(event)}>{name}</label>
    {@render controls(event, name, controlId(event))}
  </div>
{/snippet}

<h3>Editor and project</h3>
{#each EDITOR_SOUNDS as [event, name] (event)}
  {@render eventRow(event, name)}
{/each}

<h3>LaTeX</h3>
{#each LATEX_SOUNDS as [event, name] (event)}
  {@render eventRow(event, name)}
{/each}

<style>
  .volume, .sound { display: flex; align-items: center; gap: 12px; }
  .volume { padding-top: 2px; }
  output, p, small { font-size: 12px; color: var(--ink-soft); }
  output { font-variant-numeric: tabular-nums; }
  p { margin: 8px 0 0; }
  h3 { color: var(--ink-soft); text-transform: uppercase; font-size: 11px; letter-spacing: 0.08em; margin: 18px 0 4px; }
  .sound { flex-wrap: wrap; row-gap: 3px; padding: 7px 0; border-top: 1px solid var(--rule); }
  label { flex: 1; cursor: pointer; }
  small { width: 100%; }
  select, input[type="number"] { font: inherit; color: var(--ink); background: var(--paper-raised); border: 1px solid var(--rule); border-radius: 6px; padding: 4px 6px; width: 132px; }
  #soundKeyboard { width: min(235px, 45vw); }
  .try { display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border-radius: 50%; color: var(--ink-soft); }
  .try:hover { color: var(--accent); }
  .try.playing { background: var(--accent); color: var(--paper-raised); }
  input { accent-color: var(--accent); }
  input[type="checkbox"] { width: 16px; height: 16px; cursor: pointer; }
  input[type="range"] { width: 160px; }
</style>
