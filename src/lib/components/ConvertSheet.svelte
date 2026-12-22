<script lang="ts">
  // Convert images to PDF: which images, and where they're used.
  import Sheet from "./Sheet.svelte";
  import { converter as c, type Item } from "../pictures/converter.svelte";

  /** Print needs about 300 dots an inch. */
  const inches = (i: Item) => (i.size!.width / 300).toFixed(1);
  function used(i: Item) {
    if (!i.uses.length) return "not used in a document";
    const [first] = i.uses;
    return `used in ${first.file}, line ${first.line}${i.uses.length > 1 ? `, and ${i.uses.length - 1} more` : ""}`;
  }
</script>

<Sheet title="Convert images to PDF" width={620} bind:open={() => c.isOpen, (v) => { if (!v) c.close(); }}>
  <p>Each image gets a PDF beside it, at full quality, and your documents use that instead. The original images stay. A PDF has the same pixels, so it won't look sharper.</p>
  {#if c.items.length}
    {#if c.items.length > 1}
      <div class="pick"><button class="btn" onclick={() => c.all(true)}>Select all</button><button class="btn" onclick={() => c.all(false)}>None</button></div>
    {/if}
    <ul>
      {#each c.items as i (i.image)}
        <li>
          <label>
            <input type="checkbox" bind:checked={i.on} disabled={!!i.problem || !!c.busy} />
            <span>
              <b>{i.image}</b>
              {#if i.problem}<small class="bad">{i.problem}</small>
              {:else}<small>{used(i)}{#if i.size}<br />{i.size.width} × {i.size.height} pixels: prints sharply up to {inches(i)} in wide{/if}</small>{/if}
            </span>
          </label>
        </li>
      {/each}
    </ul>
  {:else if !c.loading && !c.problem}
    <p class="none">There are no PNG or JPG images left to convert in this project.</p>
  {/if}
  {#if c.problem}<p class="bad" role="alert">{c.problem}</p>{/if}
  <footer>
    <span class="status" role="status">{#if c.busy || c.loading}<span class="spinner"></span> {c.busy || "Looking for images…"}{/if}</span>
    <button class="btn" onclick={() => c.close()}>{c.items.length ? "Cancel" : "Close"}</button>
    {#if c.items.length}<button class="btn primary" disabled={!c.chosen.length || !!c.busy || c.loading} onclick={() => c.convert()}>Convert {c.chosen.length || ""}</button>{/if}
  </footer>
</Sheet>

<style>
  p { margin: 0 0 12px; color: var(--ink-soft); }
  .pick { display: flex; gap: 6px; margin-bottom: 8px; }
  .pick .btn { border: 1px solid var(--rule); }
  ul { max-height: 46vh; overflow: auto; margin: 0 0 12px; padding: 0; list-style: none; border: 1px solid var(--rule); border-radius: 8px; }
  li + li { border-top: 1px solid var(--rule); }
  label { display: flex; align-items: flex-start; gap: 10px; padding: 9px 12px; cursor: pointer; }
  label > span { min-width: 0; overflow-wrap: anywhere; }
  b { font-weight: 600; }
  small { display: block; color: var(--ink-soft); font-size: 12px; line-height: 1.45; }
  .bad { color: var(--danger); }
  footer { display: flex; align-items: center; gap: 8px; }
  .status { flex: 1; color: var(--ink-soft); font-size: 13px; }
  .btn:disabled { opacity: 0.5; cursor: default; }
  .spinner { display: inline-block; width: 11px; height: 11px; border: 2px solid var(--accent-soft); border-top-color: var(--accent); border-radius: 50%; animation: spin 0.8s linear infinite; vertical-align: -1px; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
