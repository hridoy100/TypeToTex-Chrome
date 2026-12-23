<script lang="ts">
  import { tick, untrack } from "svelte";
  import TexSetup from "./TexSetup.svelte";
  import Sheet from "./Sheet.svelte";
  import { app } from "../store.svelte";
  import type { Engine, Entry } from "../api";
  import { editorThemes, TYPETOTEX_THEME } from "../editor/themes";
  import ThemeSwatch from "./ThemeSwatch.svelte";
  import { COMPILE_MODES, type CompileMode } from "../compileModes";
  import type { AiProvider, AiSettings } from "../api";
  import { BROWSER_MODELS, allowServer, deleteDownloaded, downloadedModels, pickModel, type Downloaded, type Readiness } from "../ai/models";
  import { VISION_MODELS } from "../ai/vision";
  import ModelGate from "./ModelGate.svelte";
  import { suggestions } from "../ai/suggestions.svelte";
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

  const sections = ["General", "AI", "Themes", "Sounds"] as const;
  let section = $state<(typeof sections)[number]>("General");
  // AI Fix asks for Settings to show its model, which is under AI.
  $effect(() => {
    if (app.settingsAsk) section = "AI";
  });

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

  const providers: Array<[AiProvider, string]> = [
    ["auto", "Automatic"],
    ["chrome", "Chrome's built-in model"],
    ["webllm", "A model in the browser (WebGPU)"],
    ["server", "A model server on this computer"],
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
    if (!open || !ai.enabled) return;
    void [ai.provider, ai.model, ai.serverUrl, ai.serverModel];
    refreshStatus();
  });

  function statusText(s: { name: string; r: Readiness }): string {
    switch (s.r.state) {
      case "ready": return `${s.name} is ready.`;
      case "download": return `${s.name} will be downloaded (${s.r.size}) the first time you use it.`;
      case "downloading": return `Chrome is downloading ${s.name}.`;
      case "permission": return "TypeToTeX needs your permission to reach the server.";
      case "unavailable": return s.r.reason;
    }
  }

  // Models downloaded into this browser, and the space they take.
  let downloads = $state<Downloaded[] | null>(null);
  let deleting = $state<string | null>(null);
  async function refreshDownloads() {
    downloads = await downloadedModels().catch(() => []);
  }
  $effect(() => {
    if (!open || section !== "AI") return;
    refreshDownloads();
    if (ai.enabled) untrack(() => void suggestions.refresh());
  });
  async function remove(m: Downloaded) {
    deleting = m.id;
    try {
      await deleteDownloaded(m.id);
      void suggestions.refresh();
      app.notify(`${m.name} was deleted from this computer.`);
    } catch (e) {
      app.notify(`Couldn't delete ${m.name}: ${String(e)}`, "error");
    } finally {
      deleting = null;
      refreshDownloads();
      refreshStatus();
    }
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
    <h3>Editor</h3>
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
    <label class="row">
      <span>Join broken lines when pasting<small>For text copied from a chat, a terminal or a PDF. Paragraphs, lists, tables, code and line breaks you chose stay.</small></span>
      <input type="checkbox" checked={app.settings.tidyPaste} onchange={(e) => app.updateSettings({ tidyPaste: e.currentTarget.checked })} />
    </label>

    <label class="row">
      <span>Save images as PDF too<small>PNG and JPG images you upload get a PDF beside them, and pasted pictures are saved as PDF. The quality stays the same. For images you already have: Convert images to PDF, in the command palette (Ctrl+K).</small></span>
      <input type="checkbox" checked={app.settings.imagesToPdf} onchange={(e) => app.updateSettings({ imagesToPdf: e.currentTarget.checked })} />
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
      <span>TypeToTeX for Chrome {__APP_VERSION__}<small>Get newer versions from the project's Releases page.</small></span>
    </div>
  </div>

  <div role="tabpanel" id="settings-panel-AI" aria-labelledby="settings-tab-AI" hidden={section !== "AI"}>
    <label class="row">
      <span>AI features<small>Chat, questions about figures, AI Fix, improving your writing and more, with models that run on your computer. Nothing is downloaded until you agree. Off hides them all and frees the memory they use; downloaded models stay until you delete them.</small></span>
      <input type="checkbox" role="switch" checked={ai.enabled} onchange={(e) => setAi({ enabled: e.currentTarget.checked })} />
    </label>

    <h3>While you write</h3>
    <label class="row">
      <span>Suggest words<small>A list as you type: words from your project first, then common academic words and similar words. Tab takes the first, ↓ picks another, Esc closes it, Ctrl+Space opens it. Needs no AI model.</small></span>
      <input type="checkbox" checked={app.settings.wordHints} onchange={(e) => app.updateSettings({ wordHints: e.currentTarget.checked })} />
    </label>
    {#if ai.enabled}
    <label class="row">
      <span>Suggest the rest of the sentence<small>An AI model continues in grey text when you pause after a space. Tab accepts, Ctrl+→ takes one word, Esc dismisses, Alt+\ asks now. It stops before any number or citation your text doesn't have.</small></span>
      <input type="checkbox" checked={ai.suggestions} onchange={(e) => setAi({ suggestions: e.currentTarget.checked })} />
    </label>
    {#if ai.suggestions}
      <div class="row model">
        <span>{suggestions.model ? `On, with ${suggestions.model}.` : suggestions.model === null ? "Needs a model on this computer." : "Looking for a model…"}</span>
        {#if suggestions.model === null && suggestions.setup.phase === "idle"}<button class="btn" onclick={() => suggestions.turnOn()}>Set it up</button>{/if}
      </div>
      <ModelGate run={suggestions.setup} purpose="Autocomplete" working="Getting ready…" onclose={() => {}} />
    {/if}

    <h3>Models</h3>
    <label class="row">
      <span>Model<small>For AI Fix, autocomplete and improving your writing. Runs on your computer: the document isn't sent anywhere.</small></span>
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
    <div class="row">
      <span>Status<small>{status ? statusText(status) : "Checking…"}</small></span>
      <div class="stepper">
        {#if status?.r.state === "permission"}<button class="btn" onclick={allow}>Allow access</button>{/if}
        <button class="btn" onclick={refreshStatus}>Check again</button>
      </div>
    </div>

    {#if ai.provider === "server"}
      <label class="row">
        <span>Vision model name<small>For figures, and tables and formulas in pictures: a model that can see, such as qwen2.5-vl-3b-instruct or gemma-3-4b-it. Leave empty to use the model above. PDF figures with words in them work with either.</small></span>
        <input type="text" value={ai.serverVisionModel} placeholder={ai.serverModel} spellcheck="false" onchange={(e) => setAi({ serverVisionModel: e.currentTarget.value.trim() })} />
      </label>
    {:else}
      <label class="row">
        <span>Model for pictures<small>Describes figures and copies tables and formulas from pictures. It can also write, so autocomplete and grammar use it when no other model is downloaded. {ai.provider === "chrome" ? "Not used while Model is set to Chrome's built-in model. " : ""}{VISION_MODELS.find((m) => m.id === ai.visionModel)?.note ?? ""} Downloaded only when you first use it, after you agree.</small></span>
        <select value={ai.visionModel} onchange={(e) => setAi({ visionModel: e.currentTarget.value, visionPicked: true })}>
          {#each VISION_MODELS as m (m.id)}<option value={m.id}>{m.name} ({m.size})</option>{/each}
        </select>
      </label>
    {/if}

    {/if}

    <div class="row downloads">
      <span>Downloaded models<small>Kept in Chrome's storage for this extension. Chrome's built-in model is managed by Chrome.</small></span>
      {#if downloads === null}
        <small class="none">Checking…</small>
      {:else if downloads.length === 0}
        <small class="none">None</small>
      {/if}
    </div>
    {#each downloads ?? [] as m (m.id)}
      <div class="row model">
        <span>{m.name}<small>{m.use} · {m.size}</small></span>
        <button class="btn" disabled={deleting !== null} onclick={() => remove(m)}>{deleting === m.id ? "Deleting…" : "Delete"}</button>
      </div>
    {/each}

    <label class="row">
      <span>Point out figures without a description<small>For readers using a screen reader. {ai.enabled ? "A Describe button drafts one, which you check before it goes in." : "They hear the description in place of the picture."}</small></span>
      <input type="checkbox" checked={ai.figureNotes} onchange={(e) => setAi({ figureNotes: e.currentTarget.checked })} />
    </label>
  </div>

  <div role="tabpanel" id="settings-panel-Themes" aria-labelledby="settings-tab-Themes" hidden={section !== "Themes"}>
    <h3>App</h3>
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
    <h3>Editor colours</h3>
    <div class="themes">
      <div class="grid">
        <ThemeSwatch id={TYPETOTEX_THEME} name="TypeToTeX" selected={app.settings.editorTheme === TYPETOTEX_THEME} onpick={() => app.updateSettings({ editorTheme: TYPETOTEX_THEME })} />
        {#each editorThemes as t (t.id)}
          <ThemeSwatch id={t.id} name={t.name} colors={t.colors} selected={app.settings.editorTheme === t.id} onpick={() => app.updateSettings({ editorTheme: t.id })} />
        {/each}
      </div>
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
  .row.model { border-top: none; padding: 4px 0 4px 14px; }
  .row .none { color: var(--ink-faint); font-size: 12px; }
  .row small { display: block; font-size: 11.5px; color: var(--ink-faint); max-width: 320px; }
  .themes { padding: 8px 0; border-top: 1px solid var(--rule); }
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
