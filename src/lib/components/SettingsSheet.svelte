<script lang="ts">
  import Sheet from "./Sheet.svelte";
  import { app } from "../store.svelte";
  import type { Engine, Entry } from "../api";
  import { editorThemes, TYPETOTEX_THEME } from "../editor/themes";
  import ThemeSwatch from "./ThemeSwatch.svelte";
  import { COMPILE_MODES, type CompileMode } from "../compileModes";
  import type { AiProvider, AiSettings } from "../api";
  import { BROWSER_MODELS, allowServer, deleteBrowserModel, pickModel, type Readiness } from "../ai/models";

  let { open = $bindable(false), onTexSetup }: { open?: boolean; onTexSetup: () => void } = $props();

  function texFiles(entries: Entry[], out: string[] = []): string[] {
    for (const e of entries) e.children ? texFiles(e.children, out) : e.name.endsWith(".tex") && out.push(e.path);
    return out;
  }

  const providers: Array<[AiProvider, string]> = [
    ["auto", "Automatic"],
    ["chrome", "Chrome's built-in model"],
    ["webllm", "A model in the browser (WebGPU)"],
    ["server", "A model server on this computer"],
    ["off", "Off"],
  ];

  const ai = $derived(app.settings.ai);
  const setAi = (patch: Partial<AiSettings>) => app.updateSettings({ ai: { ...app.settings.ai, ...patch } });

  // What the chosen model needs before AI Fix can use it.
  let status = $state<{ name: string; r: Readiness } | null>(null);
  let statusSeq = 0;
  async function refreshStatus() {
    const seq = ++statusSeq;
    status = null;
    const model = await pickModel($state.snapshot(app.settings.ai)).catch(() => null);
    if (!model) return;
    const r = await model.readiness().catch((e): Readiness => ({ state: "unavailable", reason: String(e) }));
    if (seq === statusSeq) status = { name: model.name, r };
  }
  $effect(() => {
    if (!open) return;
    void [ai.provider, ai.model, ai.serverUrl, ai.serverModel];
    refreshStatus();
  });

  function statusText(s: { name: string; r: Readiness }): string {
    switch (s.r.state) {
      case "ready": return `${s.name} is ready.`;
      case "download": return `${s.name} will be downloaded (${s.r.size}) the first time you use AI Fix.`;
      case "downloading": return `Chrome is downloading ${s.name}.`;
      case "permission": return "TypeToTeX needs your permission to reach the server.";
      case "unavailable": return s.r.reason;
    }
  }

  async function removeModel() {
    await deleteBrowserModel(ai.model).catch((e) => app.notify(String(e), "error"));
    app.notify("The downloaded model was removed.");
    refreshStatus();
  }

  async function allow() {
    await allowServer(ai.serverUrl);
    refreshStatus();
  }

  const engines: Array<[Engine | null, string]> = [
    [null, "Automatic"],
    ["pdflatex", "pdfLaTeX"],
    ["xelatex", "XeLaTeX"],
    ["lualatex", "LuaLaTeX (built with XeLaTeX for now)"],
  ];
</script>

<Sheet title="Settings" bind:open width={600}>
  <h3>Appearance</h3>
  <div class="row">
    <span>Theme</span>
    <div class="seg">
      {#each [["system", "System"], ["white", "White"], ["light", "Paper"], ["dark", "Dark"]] as [value, label] (value)}
        <button class:on={app.settings.theme === value} title={value === "light" ? "Warm off-white" : value === "system" ? "Paper or Dark, following your computer" : ""} onclick={() => app.updateSettings({ theme: value as "system" | "light" | "white" | "dark" })}>{label}</button>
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
    <button class="btn" onclick={() => { open = false; onTexSetup(); }}>About the built-in TeX…</button>
  </div>

  <h3>AI assistant</h3>
  <label class="row">
    <span>Model for AI Fix<small>Runs on your computer: the document isn't sent anywhere.</small></span>
    <select value={ai.provider} onchange={(e) => setAi({ provider: e.currentTarget.value as AiProvider })}>
      {#each providers as [value, label] (value)}<option {value}>{label}</option>{/each}
    </select>
  </label>
  {#if ai.provider === "auto" || ai.provider === "webllm"}
    <label class="row">
      <span>Model in the browser<small>{ai.provider === "auto" ? "Used when Chrome has no built-in model. " : ""}{BROWSER_MODELS.find((m) => m.id === ai.model)?.note ?? ""}</small></span>
      <select value={ai.model} onchange={(e) => setAi({ model: e.currentTarget.value })}>
        {#each BROWSER_MODELS as m (m.id)}<option value={m.id}>{m.name} ({m.size})</option>{/each}
      </select>
    </label>
  {/if}
  {#if ai.provider === "server"}
    <label class="row">
      <span>Server address<small>OpenAI-compatible, such as Ollama or LM Studio, on localhost.</small></span>
      <input type="text" value={ai.serverUrl} spellcheck="false" onchange={(e) => setAi({ serverUrl: e.currentTarget.value.trim() })} />
    </label>
    <label class="row">
      <span>Model name</span>
      <input type="text" value={ai.serverModel} spellcheck="false" onchange={(e) => setAi({ serverModel: e.currentTarget.value.trim() })} />
    </label>
  {/if}
  {#if ai.provider !== "off"}
    <div class="row">
      <span>Status<small>{status ? statusText(status) : "Checking…"}</small></span>
      <div class="stepper">
        {#if status?.r.state === "permission"}<button class="btn" onclick={allow}>Allow access</button>{/if}
        {#if status?.r.state === "ready" && status.name === BROWSER_MODELS.find((m) => m.id === ai.model)?.name}<button class="btn" onclick={removeModel}>Delete download</button>{/if}
        <button class="btn" onclick={refreshStatus}>Check again</button>
      </div>
    </div>
  {/if}

  <h3>About</h3>
  <div class="row">
    <span>TypeToTeX for Chrome {__APP_VERSION__}<small>Chrome keeps the extension up to date.</small></span>
  </div>
</Sheet>

<style>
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
  input[type="text"] { font: 12.5px var(--font-mono); color: var(--ink); background: var(--paper-raised); border: 1px solid var(--rule); border-radius: 6px; padding: 4px 6px; width: 240px; }
  select { font: inherit; color: var(--ink); background: var(--paper-raised); border: 1px solid var(--rule); border-radius: 6px; padding: 4px 6px; max-width: 280px; }
  input[type="checkbox"] { accent-color: var(--accent); width: 16px; height: 16px; }
  .note { font-size: 12px; color: var(--ink-faint); margin: 2px 0 8px; }
  .note code { font: 11px var(--font-mono); }
</style>
