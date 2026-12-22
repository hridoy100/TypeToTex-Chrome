<script lang="ts">
  import Icon from "./Icon.svelte";
  import Sheet from "./Sheet.svelte";
  import { api, type ToolchainStatus } from "../api";

  let { open = $bindable(false), onBack }: { open?: boolean; onBack?: () => void } = $props();

  let status = $state<ToolchainStatus | null>(null);

  $effect(() => {
    if (open && !status) api.toolchainStatus().then((s) => (status = s)).catch(() => (status = null));
  });
</script>

<Sheet title="Built-in TeX" bind:open width={600}>
  {#snippet actions()}
    {#if onBack}
      <button class="btn back" onclick={onBack}><Icon name="arrow-left" /> Back to Settings</button>
    {/if}
  {/snippet}
  <div class="banner">
    <strong>Ready to compile.</strong> TypeToTeX runs {status?.distribution ?? "TeX Live"} inside Chrome, compiled to WebAssembly.
    Your files are read from the folder you opened, and the PDF is written back to it. Nothing is uploaded, and it works offline.
  </div>

  {#if status}
    <table>
      <tbody>
        {#each status.tools as t (t.name)}
          <tr>
            <td class="mark" class:yes={t.path}>{t.path ? "✓" : "–"}</td>
            <td><code>{t.name}</code></td>
            <td class="purpose">{t.purpose}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}

  <h3>What's included</h3>
  <p>The core of TeX Live plus the common LaTeX package collections: amsmath, graphicx, hyperref, geometry, beamer, tikz, natbib, siunitx and more.</p>

  <h3>Limits in the browser</h3>
  <ul>
    <li>No shell escape, so packages that run other programs (such as <code>minted</code>) don't work.</li>
    <li>Bibliographies use BibTeX. For biblatex, add <code>backend=bibtex</code>.</li>
    <li>A package that isn't bundled stops the build with "File not found". Copying its <code>.sty</code> file into the project folder fixes that.</li>
    <li>The first build after opening Chrome takes a few seconds longer while TeX loads.</li>
  </ul>
</Sheet>

<style>
  .back { color: var(--accent); margin-right: 6px; }
  .banner { padding: 12px 14px; border-radius: 10px; background: color-mix(in srgb, #16a34a 12%, transparent); margin-bottom: 14px; line-height: 1.5; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 6px 4px; border-top: 1px solid var(--rule); vertical-align: top; }
  .mark { width: 22px; text-align: center; color: var(--ink-faint); }
  .mark.yes { color: #16a34a; }
  code { font: 12px var(--font-mono); }
  .purpose { color: var(--ink-soft); }
  h3 { font: 600 15px var(--font-display); margin: 22px 0 6px; }
  p, li { color: var(--ink-soft); line-height: 1.5; }
  ul { padding-left: 20px; margin: 0; display: grid; gap: 6px; }
</style>
