<script lang="ts">
  import { tick } from "svelte";
  import TexSetup from "./TexSetup.svelte";
  import Sheet from "./Sheet.svelte";
  import { app } from "../store.svelte";
  import type { Engine, Entry } from "../api";
  import { editorThemes, TYPETOTEX_THEME } from "../editor/themes";
  import ThemeSwatch from "./ThemeSwatch.svelte";
  import { COMPILE_MODES, type CompileMode } from "../compileModes";
  import SoundSettings from "./SoundSettings.svelte";

  let { open = $bindable(false) }: { open?: boolean } = $props();
  let aboutOpen = $state(false);
  let generalPanel: HTMLDivElement;
  let aboutButton: HTMLButtonElement;
  let scrollTop = 0;

  function showAbout() {
    scrollTop = generalPanel.scrollTop;
    open = false;
    aboutOpen = true;
  }

  async function backToSettings() {
    aboutOpen = false;
    open = true;
    await tick();
    generalPanel.scrollTop = scrollTop;
    aboutButton.focus({ preventScroll: true });
  }

  const sections = ["General", "Sounds"] as const;
  let section = $state<(typeof sections)[number]>("General");

  function navigateTabs(e: KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const index = sections.indexOf(section);
    const next = e.key === "Home" ? 0 : e.key === "End" ? sections.length - 1
      : (index + (e.key === "ArrowRight" ? 1 : -1) + sections.length) % sections.length;
    section = sections[next];
    document.getElementById(`settings-tab-${section}`)?.focus();
  }

  function texFiles(entries: Entry[], out: string[] = []): string[] {
    for (const e of entries) e.children ? texFiles(e.children, out) : e.name.endsWith(".tex") && out.push(e.path);
    return out;
  }

  const engines: Array<[Engine | null, string]> = [
    [null, "Automatic"],
    ["pdflatex", "pdfLaTeX"],
    ["xelatex", "XeLaTeX"],
    ["lualatex", "LuaLaTeX (built with XeLaTeX for now)"],
  ];
</script>

<TexSetup bind:open={aboutOpen} onBack={backToSettings} />

<Sheet title="Settings" bind:open width={600}>
  {#snippet tabs()}
    <div class="sections" role="tablist" aria-label="Settings">
      {#each sections as name (name)}
        <button role="tab" id="settings-tab-{name}" aria-controls="settings-panel-{name}"
          aria-selected={section === name} tabindex={section === name ? 0 : -1}
          onclick={() => section = name} onkeydown={navigateTabs}>{name}</button>
      {/each}
    </div>
  {/snippet}

  <div bind:this={generalPanel} role="tabpanel" id="settings-panel-General" aria-labelledby="settings-tab-General" hidden={section !== "General"}>
    <h3>Appearance</h3>
    <div class="row">
      <span>Theme</span>
      <div class="seg">
        {#each [["system", "System"], ["white", "White"], ["light", "Paper"], ["dark", "Dark"]] as [value, label] (value)}
          <button class:on={app.settings.theme === value} title={value === "light" ? "Warm off-white" : value === "system" ? "White or Dark, following your computer" : ""} onclick={() => app.updateSettings({ theme: value as "system" | "light" | "white" | "dark" })}>{label}</button>
        {/each}
      </div>
    </div>
    <div class="row">
      <span>PDF in the dark theme<small>Dark pages are easier on the eyes; white shows the document as it will print.</small></span>
      <div class="seg">
        <button class:on={app.settings.pdfDark} onclick={() => app.updateSettings({ pdfDark: true })}>Dark</button>
        <button class:on={!app.settings.pdfDark} onclick={() => app.updateSettings({ pdfDark: false })}>White</button>
      </div>
    </div>
    <div class="themes">
      <span class="label">Editor colours</span>
      <div class="grid">
        <ThemeSwatch id={TYPETOTEX_THEME} name="TypeToTeX" selected={app.settings.editorTheme === TYPETOTEX_THEME} onpick={() => app.updateSettings({ editorTheme: TYPETOTEX_THEME })} />
        {#each editorThemes as t (t.id)}
          <ThemeSwatch id={t.id} name={t.name} colors={t.colors} selected={app.settings.editorTheme === t.id} onpick={() => app.updateSettings({ editorTheme: t.id })} />
        {/each}
      </div>
    </div>
    <div class="row">
      <span>Editor text size</span>
      <div class="stepper">
        <button class="btn" onclick={() => app.updateSettings({ editorFontSize: Math.max(10, app.settings.editorFontSize - 1) })}>−</button>
        <span>{app.settings.editorFontSize}px</span>
        <button class="btn" onclick={() => app.updateSettings({ editorFontSize: Math.min(24, app.settings.editorFontSize + 1) })}>+</button>
      </div>
    </div>
    <label class="row">
      <span>Wrap long lines</span>
      <input type="checkbox" checked={app.settings.wordWrap} onchange={(e) => app.updateSettings({ wordWrap: e.currentTarget.checked })} />
    </label>

    <h3>Compiling</h3>
    <label class="row">
      <span>Compile when saving</span>
      <input type="checkbox" checked={app.settings.compileOnSave} onchange={(e) => app.updateSettings({ compileOnSave: e.currentTarget.checked })} />
    </label>

    <label class="row">
      <span>Compile mode <small>{COMPILE_MODES.find((m) => m.id === app.settings.compileMode)?.detail}</small></span>
      <select value={app.settings.compileMode} onchange={(e) => app.updateSettings({ compileMode: e.currentTarget.value as CompileMode })}>
        {#each COMPILE_MODES as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
      </select>
    </label>

    {#if app.project}
      <label class="row">
        <span>Main document</span>
        <select value={app.mainFile ?? ""} onchange={(e) => app.setMainFile(e.currentTarget.value)}>
          {#each texFiles(app.tree) as f (f)}<option value={f}>{f}</option>{/each}
        </select>
      </label>
      <label class="row">
        <span>Engine</span>
        <select value={app.engine ?? ""} onchange={(e) => app.setEngine((e.currentTarget.value || null) as Engine | null)}>
          {#each engines as [value, label] (label)}<option value={value ?? ""}>{label}</option>{/each}
        </select>
      </label>
      <p class="note">Saved with this project. Automatic uses a <code>% !TeX program</code> comment if the document has one, otherwise pdfLaTeX.</p>
    {/if}

    <div class="row">
      <span>TeX<small>TeX Live 2023 runs inside Chrome. Nothing is installed or uploaded.</small></span>
      <button bind:this={aboutButton} class="btn" onclick={showAbout}>About the built-in TeX…</button>
    </div>

    <h3>About</h3>
    <div class="row">
      <span>TypeToTeX for Chrome {__APP_VERSION__}<small>Chrome keeps the extension up to date.</small></span>
    </div>
  </div>

  <div role="tabpanel" id="settings-panel-Sounds" aria-labelledby="settings-tab-Sounds" hidden={section !== "Sounds"}>
    {#if section === "Sounds"}<SoundSettings />{/if}
  </div>
</Sheet>

<style>
  .sections { display: flex; gap: 20px; border-bottom: 1px solid var(--rule); padding: 0 22px; }
  .sections button { color: var(--ink-soft); padding: 6px 2px 9px; border-bottom: 2px solid transparent; font-weight: 500; }
  .sections button:hover { color: var(--ink); }
  .sections button[aria-selected="true"] { color: var(--accent); border-color: var(--accent); }
  [role="tabpanel"] { height: 100%; overflow-y: auto; padding: 16px 22px 22px; }
  h3 { font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-faint); font-weight: 500; margin: 18px 0 4px; }
  h3:first-child { margin-top: 0; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 8px 0; border-top: 1px solid var(--rule); }
  .row > span { color: var(--ink-soft); }
  .row small { display: block; font-size: 11.5px; color: var(--ink-faint); max-width: 320px; }
  .themes { padding: 8px 0; border-top: 1px solid var(--rule); }
  .label { color: var(--ink-soft); display: block; margin-bottom: 8px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .seg { display: flex; border: 1px solid var(--rule); border-radius: 7px; overflow: hidden; }
  .seg button { padding: 4px 12px; }
  .seg button.on { background: var(--accent); color: white; }
  .stepper { display: flex; align-items: center; gap: 4px; }
  .stepper span { width: 44px; text-align: center; font-variant-numeric: tabular-nums; }
  select { font: inherit; color: var(--ink); background: var(--paper-raised); border: 1px solid var(--rule); border-radius: 6px; padding: 4px 6px; max-width: 280px; }
  input[type="checkbox"] { accent-color: var(--accent); width: 16px; height: 16px; }
  .note { font-size: 12px; color: var(--ink-faint); margin: 2px 0 8px; }
  .note code { font: 11px var(--font-mono); }
</style>
