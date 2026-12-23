<script lang="ts">
  import FileTree from "./FileTree.svelte";
  import OutlinePanel from "./OutlinePanel.svelte";

  import ChatPanel from "./ChatPanel.svelte";
  import { aiOn } from "../ai/on";

  let { tab = $bindable("files") }: { tab?: "files" | "outline" | "chat" } = $props();
</script>

<div class="rail">
  <div class="tabs" role="tablist">
    <button role="tab" aria-selected={tab === "files"} class:on={tab === "files"} onclick={() => (tab = "files")}>Files</button>
    <button role="tab" aria-selected={tab === "outline"} class:on={tab === "outline"} onclick={() => (tab = "outline")}>Outline</button>
    {#if aiOn()}<button role="tab" aria-selected={tab === "chat"} class:on={tab === "chat"} onclick={() => (tab = "chat")}>Chat</button>{/if}
  </div>
  <div class="panel">
    {#if tab === "files"}<FileTree />{:else if tab === "outline"}<OutlinePanel />{:else}<ChatPanel />{/if}
  </div>
</div>

<style>
  .rail { height: 100%; display: flex; flex-direction: column; }
  .tabs { display: flex; gap: 14px; padding: 10px 16px 0; border-bottom: 1px solid var(--rule); flex: none; }
  .tabs button {
    font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-faint);
    padding: 4px 0 8px; border-bottom: 2px solid transparent; margin-bottom: -1px;
  }
  .tabs button:hover { color: var(--ink-soft); }
  .tabs button.on { color: var(--ink); border-bottom-color: var(--accent); }
  .panel { flex: 1; min-height: 0; }
</style>
