<script lang="ts">
  import Sheet from "./Sheet.svelte";
  import { api, pickFolder, type TemplateInfo } from "../api";
  import { app } from "../store.svelte";
  import { validName } from "../paths";

  let { open = $bindable(false) }: { open?: boolean } = $props();

  let templates = $state<TemplateInfo[]>([]);
  let chosen = $state("article");
  let name = $state("my-paper");
  let parent = $state<string | null>(null);
  let busy = $state(false);

  $effect(() => {
    if (open && !templates.length) api.listTemplates().then((t) => (templates = t));
  });

  const problem = $derived(validName(name));

  async function choose() {
    const p = await pickFolder("Choose where to create the project");
    if (p) parent = p;
  }

  async function create() {
    if (!parent || problem) return;
    busy = true;
    try {
      const root = await api.createProject(parent, name.trim(), chosen);
      open = false;
      await app.openProject(root);
    } catch (e) {
      app.notify(String(e), "error");
    } finally {
      busy = false;
    }
  }
</script>

<Sheet title="New project" bind:open width={620}>
  <div class="grid">
    {#each templates as t (t.id)}
      <button class="tpl" class:on={chosen === t.id} onclick={() => (chosen = t.id)}>
        <span class="thumb {t.id}"><i></i><i></i><i></i></span>
        <strong>{t.name}</strong>
        <span>{t.description}</span>
      </button>
    {/each}
  </div>

  <label class="row">
    <span>Folder name</span>
    <input class="field" bind:value={name} spellcheck="false" />
  </label>
  {#if problem}<p class="err">{problem}</p>{/if}

  <div class="row">
    <span>Location</span>
    <button class="btn loc" onclick={choose}>{parent ? parent.slice(parent.indexOf("/") + 1) : "Choose a folder…"}</button>
  </div>

  <div class="actions">
    <button class="btn" onclick={() => (open = false)}>Cancel</button>
    <button class="btn primary" disabled={!parent || !!problem || busy} onclick={create}>{busy ? "Creating…" : "Create project"}</button>
  </div>
</Sheet>

<style>
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
  .tpl {
    display: flex; flex-direction: column; gap: 4px; text-align: left; padding: 10px;
    border: 1px solid var(--rule); border-radius: 10px; font-size: 12px; color: var(--ink-soft);
  }
  .tpl strong { color: var(--ink); font-size: 13px; }
  .tpl:hover { border-color: var(--ink-faint); }
  .tpl.on { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-soft); }
  .thumb {
    height: 74px; border-radius: 4px; background: var(--paper); border: 1px solid var(--rule);
    display: flex; flex-direction: column; gap: 6px; padding: 10px; margin-bottom: 4px;
  }
  .thumb i { display: block; height: 4px; border-radius: 2px; background: var(--rule); }
  .thumb i:first-child { width: 60%; background: var(--ink-faint); }
  .thumb.blank i { opacity: 0.4; }
  .thumb.slides { aspect-ratio: auto; justify-content: center; background: var(--accent-soft); }
  .thumb.thesis i:first-child { width: 40%; margin: 0 auto; }
  .row { display: grid; grid-template-columns: 110px 1fr; align-items: center; gap: 10px; margin-top: 10px; }
  .row > span { color: var(--ink-soft); }
  .loc { justify-content: flex-start; border: 1px dashed var(--rule); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .err { color: var(--danger); margin: 4px 0 0 120px; font-size: 12px; }
  .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 22px; }
  .btn.primary:disabled { opacity: 0.5; cursor: default; }
</style>
