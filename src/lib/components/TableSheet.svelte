<script lang="ts">
  // Improve table: choose what to change, compare before and after, then apply.
  import Sheet from "./Sheet.svelte";
  import { tables, type Picture } from "../tables/tables.svelte";

  import { gridOf, type Cell } from "../tables/arrange";
  import { headerRows, plainText } from "../tables/table";

  const o = $derived(tables.options);
  const arranged = $derived(tables.arranged);
  const grid = $derived(arranged && gridOf(arranged));
  const head = $derived(arranged ? headerRows(arranged) : 0);
  const area = $derived(tables.area);
  const chosen = (c: Cell) => !!area && c.row >= area.r1 && c.row <= area.r2 && c.col >= area.c1 && c.col <= area.c2;
  /** The cell a choice started from: dragging or Shift+click goes on from it. */
  let start: Cell | null = null;
  function press(e: MouseEvent, c: Cell) {
    if (!e.shiftKey || !start) start = c;
    tables.choose(start, c);
  }
  function drag(e: PointerEvent, c: Cell) {
    if (e.buttons === 1 && start) tables.choose(start, c);
  }
  const t = $derived(tables.table);
  const set = (patch: Partial<typeof tables.options>) => {
    Object.assign(tables.options, patch);
    tables.update();
  };
  // Both pictures at the same scale, so a narrower table looks narrower.
  const widest = $derived(Math.max(tables.before?.width ?? 0, tables.after?.width ?? 0, 1));
</script>

{#snippet picture(title: string, p: Picture | null)}
  <figure>
    <figcaption>
      <b>{title}</b>
      {#if p}<span class={["fit", { wide: p.over > 0.5 }]}>{t?.scaled ? "" : p.over > 0.5 ? `${Math.round(p.over)} pt too wide` : "Fits the page"}</span>{/if}
    </figcaption>
    <div class="paper">
      {#if p}<img src={p.url} alt="{title}: the table as typeset" style:width="{Math.min(1.35 * p.width, (100 * p.width) / widest * 7.4)}px" />
      {:else if tables.busy}<span class="wait">…</span>
      {:else}<span class="wait">TeX made no picture of it. Check the document for errors.</span>{/if}
    </div>
  </figure>
{/snippet}

<Sheet title="Improve table" width={840} bind:open={() => tables.isOpen, (v) => { if (!v) tables.close(); }}>
  {#if t}
    {#snippet pick(label: string, key: "across" | "down" | "titles" | "cells" | "space", choices: Array<[string, string]>)}
      <label>{label}
        <select value={o[key]} onchange={(e) => set({ [key]: e.currentTarget.value })}>
          {#each choices as [value, name] (value)}<option {value} disabled={value === "numbers" && !tables.canAlign && o.cells !== "numbers"}>{name}</option>{/each}
        </select>
      </label>
    {/snippet}
    <div class="options">
      {@render pick("Horizontal lines", "across", [["keep", "As they are"], ["few", "Top, header, bottom"], ["all", "Under every row"], ["none", "None"]])}
      {@render pick("Vertical lines", "down", [["keep", "As they are"], ["none", "None"], ["between", "Between columns"], ["all", "Between and around"]])}
      {@render pick("Titles", "titles", [["keep", "As they are"], ["center", "Centered"]])}
      {@render pick("Cells", "cells", [["keep", "As they are"], ["numbers", "Numbers lined up"], ["center", "Centered"], ["left", "Left"]])}
      {@render pick("Spacing", "space", [["keep", "As it is"], ["compact", "Compact"], ["roomy", "Roomy"]])}
      <label>Sort by
        <select value={o.sort} disabled={!!tables.sortProblem} onchange={(e) => set({ sort: e.currentTarget.value })}>
          <option value="">Keep the order</option>
          {#each tables.columnNames as name, i (i)}<option value={String(i)}>{name}</option>{/each}
        </select>
      </label>
      {#if o.sort !== ""}
        <label>Order
          <select value={o.descending ? "down" : "up"} onchange={(e) => set({ descending: e.currentTarget.value === "down" })}>
            <option value="up">Low to high, A to Z</option>
            <option value="down">High to low, Z to A</option>
          </select>
        </label>
      {/if}
    </div>
    <div class="options checks">
      <label title="Only changes a table that sticks out of the text"><input type="checkbox" checked={o.fit} disabled={t.scaled} onchange={(e) => set({ fit: e.currentTarget.checked })} /> Fit the page</label>
      <label title="Adds a first column with 1, 2, 3…"><input type="checkbox" checked={o.number} disabled={!!tables.numberProblem} onchange={(e) => set({ number: e.currentTarget.checked })} /> Number the rows</label>
      <button class="btn small" disabled={!!tables.swapProblem} onclick={() => tables.swap()}>Swap rows and columns</button>
    </div>
    {#if t.scaled || tables.numberProblem || tables.swapProblem || tables.sortProblem}
      <!-- Reasons in plain sight: a control that's off shouldn't leave you guessing. -->
      <ul class="why">
        {#if t.scaled}<li>Fit the page: already scaled by \resizebox.</li>{/if}
        {#if tables.numberProblem}<li>Number the rows: {tables.numberProblem}</li>{/if}
        {#if tables.swapProblem}<li>Swap: {tables.swapProblem}</li>{/if}
        {#if tables.sortProblem}<li>Sort: {tables.sortProblem}</li>{/if}
      </ul>
    {/if}

    {#if grid}
      <details class="arrange">
        <summary>Move, join or split rows, columns and cells</summary>
        <div class="tools" role="group" aria-label="Change the chosen cells">
          <span>Row</span>
          <button class="btn small" aria-label="Move the row up" title="Move the row up" disabled={!area} onclick={() => tables.move("rows", -1)}>↑</button>
          <button class="btn small" aria-label="Move the row down" title="Move the row down" disabled={!area} onclick={() => tables.move("rows", 1)}>↓</button>
          <span>Column</span>
          <button class="btn small" aria-label="Move the column left" title="Move the column left" disabled={!area} onclick={() => tables.move("columns", -1)}>←</button>
          <button class="btn small" aria-label="Move the column right" title="Move the column right" disabled={!area} onclick={() => tables.move("columns", 1)}>→</button>
          <span>Cells</span>
          <button class="btn small" title="One cell across the chosen columns and rows" disabled={!area} onclick={() => tables.join()}>Join</button>
          <button class="btn small" disabled={!area} onclick={() => tables.split()}>Split</button>
          <button class="btn small" disabled={!tables.canUndo} onclick={() => tables.undoEdit()}>Undo</button>
          <span class="hint" role="status">{#if tables.editProblem}<span class="bad">{tables.editProblem}</span>{:else if !area}Click a cell. Drag or Shift+click for more.{/if}</span>
        </div>
        <div class="grid">
          <table>
            <tbody>
              {#each { length: grid.rows } as _, row (row)}
                <tr class:head={row < head}>
                  {#each grid.cells.filter((c) => c.row === row).sort((a, b) => a.col - b.col) as c (c.col)}
                    <td rowspan={c.rows} colspan={c.cols}>
                      <button type="button" aria-pressed={chosen(c)} onpointerdown={(e) => { e.currentTarget.releasePointerCapture?.(e.pointerId); press(e, c); }} onpointerenter={(e) => drag(e, c)} onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (!e.shiftKey || !start) start = c; tables.choose(start, c); } }}>{plainText(c.text) || "\u00a0"}</button>
                    </td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </details>
    {/if}

    {@render picture("Before", tables.before)}
    {@render picture("After", tables.after)}
    {#if tables.fitNote}<p class="note">To fit: {tables.fitNote}</p>{/if}
    {#if tables.changed && !tables.busy}
      <details>
        <summary>Show the LaTeX</summary>
        <pre>{tables.text}</pre>
      </details>
    {/if}
  {/if}

  {#if tables.problem}<p class="bad" role="alert">{tables.problem}</p>{/if}

  <footer>
    <span class="status" role="status">
      {#if tables.busy}<span class="spinner"></span> {tables.busy}
      {:else if tables.problem || !t}&nbsp;
      {:else if !tables.changed}Nothing to change with these options.
      {:else if tables.check?.state === "checking"}<span class="spinner"></span> Checking the whole document…
      {:else if tables.check?.state === "ok"}<span class="ok">All {tables.cellCount} filled cells kept, and the document compiles without new errors.</span>{#if tables.added.length}{" "}Adds {tables.added.join(", ")}.{/if}
      {:else if tables.check?.state === "errors"}<span class="bad">With this table, TeX reports: {tables.check.errors[0].message}</span>
      {/if}
    </span>
    <button class="btn" onclick={() => tables.close()}>{t ? "Cancel" : "Close"}</button>
    {#if t}<button class="btn primary" disabled={!!tables.busy || !!tables.problem || !tables.changed || tables.check?.state !== "ok"} onclick={() => tables.apply()}>Apply</button>{/if}
  </footer>
</Sheet>

<style>
  .options { display: grid; grid-template-columns: repeat(auto-fill, minmax(165px, 1fr)); gap: 10px 14px; padding: 6px 0 12px; }
  .options label { display: grid; gap: 3px; font-size: 12px; color: var(--ink-soft); }
  .options select { width: 100%; font-size: 13px; }
  .checks { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 20px; padding-top: 0; }
  .checks label { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--ink); }
  .btn.small { padding: 2px 9px; border: 1px solid var(--rule); font-size: 13px; }
  .why { margin: 0 0 12px; padding: 0; list-style: none; font-size: 12px; color: var(--ink-soft); }
  .tools { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 8px 0; font-size: 12px; color: var(--ink-soft); }
  .tools > span:not(:first-child) { margin-left: 8px; }
  .grid { max-height: 220px; overflow: auto; }
  table { border-collapse: collapse; font-size: 13px; }
  td { padding: 0; height: 1px; border: 1px solid var(--rule); }
  td button { width: 100%; height: 100%; min-width: 36px; max-width: 220px; padding: 3px 9px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; user-select: none; touch-action: none; }
  .head { font-weight: 600; background: var(--paper-sunk); }
  td button:hover { background: var(--accent-soft); }
  td button[aria-pressed="true"] { background: var(--accent-soft); color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
  .note, .wait { color: var(--ink-faint); }
  figure { margin: 0 0 12px; }
  figcaption { display: flex; gap: 10px; align-items: baseline; margin-bottom: 4px; }
  .fit { font-size: 12px; color: var(--ink-faint); }
  .fit.wide { color: var(--danger); }
  /* Paper stays white in the dark theme, as the table will print. */
  .paper { background: white; border: 1px solid var(--rule); border-radius: 8px; padding: 8px; min-height: 60px; max-height: 260px; overflow: auto; display: grid; place-items: center; }
  .paper img { max-width: 100%; height: auto; display: block; }
  .paper .wait { color: #6b7280; }
  p { margin: 0 0 10px; }
  .bad { color: var(--danger); }
  .ok { color: #15803d; }
  :global([data-theme="dark"]) .ok { color: #4ade80; }
  details { margin-bottom: 10px; }
  summary { cursor: pointer; color: var(--ink-soft); }
  pre { margin: 6px 0 0; padding: 10px; max-height: 220px; overflow: auto; font: 12px/1.5 var(--font-mono); background: var(--paper-sunk); border-radius: 8px; }
  footer { display: flex; align-items: center; gap: 8px; padding-top: 6px; }
  .status { flex: 1; min-width: 0; color: var(--ink-soft); font-size: 13px; }
  .btn:disabled { opacity: 0.5; cursor: default; }
  .spinner { display: inline-block; width: 11px; height: 11px; border: 2px solid var(--accent-soft); border-top-color: var(--accent); border-radius: 50%; animation: spin 0.8s linear infinite; vertical-align: -1px; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
