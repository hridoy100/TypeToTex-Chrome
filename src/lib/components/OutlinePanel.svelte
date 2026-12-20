<script lang="ts">
  import { app } from "../store.svelte";
  import { outline } from "../outline";

  const items = $derived(app.active ? outline(app.buffers[app.active]?.text ?? "") : []);
  const minLevel = $derived(Math.min(...items.map((i) => i.level), 9));
  // The heading the cursor is under.
  const current = $derived(items.findLastIndex((i) => i.line <= app.cursorLine));
</script>

<section class="outline">
  {#if items.length}
    <ul>
      {#each items as item, i (item.line + item.title)}
        <li>
          <button class:current={i === current} style:padding-left="{10 + (item.level - minLevel) * 14}px"
            onclick={() => app.revealLine(app.active!, item.line)} title="Line {item.line}">
            {item.title}
          </button>
        </li>
      {/each}
    </ul>
  {:else}
    <p>No headings in this file yet. Add a <code>\section</code> to see it here.</p>
  {/if}
</section>

<style>
  .outline { height: 100%; overflow: auto; padding: 4px 8px 24px; }
  ul { list-style: none; margin: 0; padding: 0; }
  button {
    display: block; width: 100%; text-align: left; padding: 5px 8px; border-radius: 6px;
    color: var(--ink-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    border-left: 2px solid transparent;
  }
  button:hover { background: var(--paper-sunk); color: var(--ink); }
  button.current { color: var(--ink); border-left-color: var(--accent); border-radius: 0 6px 6px 0; }
  p { color: var(--ink-faint); padding: 8px; margin: 0; }
  code { font: 12px var(--font-mono); }
</style>
