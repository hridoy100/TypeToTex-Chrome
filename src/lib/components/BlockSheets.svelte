<script lang="ts">
  // Resize, and Move to file.
  import Sheet from "./Sheet.svelte";
  import { mover, resizer } from "../blocks/blocks.svelte";

  const SIZES = [25, 50, 75, 100];
  const title = $derived(resizer.target ? `Resize the ${resizer.target.name}` : "Resize");
</script>

{#snippet status(check: typeof resizer.check, ok: string)}
  <span class="status" role="status">
    {#if check?.state === "checking"}<span class="spinner"></span> Checking that the document compiles…
    {:else if check?.state === "ok"}<span class="ok">The document compiles without new errors.</span> {ok}
    {:else if check?.state === "errors"}<span class="bad">With this change, TeX reports: {check.errors[0].message}</span>
    {/if}
  </span>
{/snippet}

<Sheet {title} width={600} bind:open={() => resizer.isOpen, (v) => { if (!v) resizer.close(); }}>
  {#if resizer.target}
    <div class="row">
      <input type="range" aria-label="Width" min="10" max="100" step="5" disabled={resizer.percent === null} value={resizer.percent ?? 100} oninput={(e) => resizer.set(Number(e.currentTarget.value))} />
      <output>{resizer.percent === null ? "Own size" : `${resizer.percent}% of the column`}</output>
    </div>
    <div class="row sizes" role="group" aria-label="Sizes">
      {#each SIZES as s (s)}<button class="btn" aria-pressed={resizer.percent === s} onclick={() => resizer.set(s)}>{s}%</button>{/each}
      <button class="btn" aria-pressed={resizer.percent === null} onclick={() => resizer.set(null)}>Own size</button>
    </div>
    <pre>{resizer.text}</pre>
  {/if}
  {#if resizer.problem}<p class="bad" role="alert">{resizer.problem}</p>{/if}
  <footer>
    {@render status(resizer.check, resizer.addsGraphicx ? "Adds graphicx." : "")}
    <button class="btn" onclick={() => resizer.close()}>{resizer.target ? "Cancel" : "Close"}</button>
    {#if resizer.target}<button class="btn primary" disabled={resizer.check?.state !== "ok"} onclick={() => resizer.apply()}>Apply</button>{/if}
  </footer>
</Sheet>

<Sheet title="Move to a file" width={600} bind:open={() => mover.isOpen, (v) => { if (!v) mover.close(); }}>
  {#if mover.parts.length}
    <div class="grid">
      <span>Move</span>
      {#if mover.parts.length > 1}
        <select class="field" aria-label="What to move" value={mover.index} onchange={(e) => mover.choose(Number(e.currentTarget.value))}>
          {#each mover.parts as p, i (p.from)}<option value={i}>{p.name}, lines {p.lines[0]}–{p.lines[1]}</option>{/each}
        </select>
      {:else}<span>{mover.parts[0].name}, lines {mover.parts[0].lines[0]}–{mover.parts[0].lines[1]}</span>{/if}
      <span>To</span>
      <span class="row">
        <label><input type="radio" name="move-to" checked={mover.toNew} onchange={() => { mover.toNew = true; mover.update(); }} /> A new file</label>
        <label><input type="radio" name="move-to" checked={!mover.toNew} disabled={!mover.others.length} onchange={() => { mover.toNew = false; mover.update(); }} /> A file you have</label>
      </span>
      <span></span>
      {#if mover.toNew}
        <input class="field" aria-label="File name" spellcheck="false" value={mover.name} oninput={(e) => { mover.name = e.currentTarget.value; mover.update(); }} />
      {:else}
        <select class="field" aria-label="File" value={mover.existing} onchange={(e) => { mover.existing = e.currentTarget.value; mover.update(); }}>
          {#each mover.others as f (f)}<option>{f}</option>{/each}
        </select>
      {/if}
    </div>
    {#if mover.nameProblem}<p class="bad" role="alert">{mover.nameProblem}</p>{/if}
    {#if mover.note}<p class="note">{mover.note}</p>{/if}
    {#if mover.text}<pre>{mover.text}</pre>{/if}
  {/if}
  {#if mover.problem}<p class="bad" role="alert">{mover.problem}</p>{/if}
  <footer>
    {@render status(mover.check, "")}
    <button class="btn" onclick={() => mover.close()}>{mover.parts.length ? "Cancel" : "Close"}</button>
    {#if mover.parts.length}<button class="btn primary" disabled={mover.check?.state !== "ok"} onclick={() => mover.apply()}>Move</button>{/if}
  </footer>
</Sheet>

<style>
  .row { display: flex; align-items: center; gap: 14px; }
  .row input[type="range"] { flex: 1; accent-color: var(--accent); }
  output { min-width: 130px; color: var(--ink-soft); }
  .sizes { gap: 6px; margin: 10px 0 14px; }
  .sizes .btn { border: 1px solid var(--rule); }
  .sizes [aria-pressed="true"] { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
  .grid { display: grid; grid-template-columns: 50px 1fr; align-items: center; gap: 10px; margin: 6px 0 12px; }
  .grid > span:nth-child(odd) { color: var(--ink-soft); }
  label { display: inline-flex; align-items: center; gap: 6px; }
  p { margin: 0 0 10px; }
  .note { color: var(--ink-soft); }
  .bad { color: var(--danger); }
  .ok { color: #15803d; }
  :global([data-theme="dark"]) .ok { color: #4ade80; }
  pre { margin: 0 0 12px; padding: 10px; max-height: 260px; overflow: auto; font: 12px/1.5 var(--font-mono); background: var(--paper-sunk); border-radius: 8px; }
  footer { display: flex; align-items: center; gap: 8px; }
  .status { flex: 1; min-width: 0; color: var(--ink-soft); font-size: 13px; }
  .btn:disabled { opacity: 0.5; cursor: default; }
  .spinner { display: inline-block; width: 11px; height: 11px; border: 2px solid var(--accent-soft); border-top-color: var(--accent); border-radius: 50%; animation: spin 0.8s linear infinite; vertical-align: -1px; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
