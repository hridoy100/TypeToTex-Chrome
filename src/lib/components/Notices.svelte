<script lang="ts">
  import { app } from "../store.svelte";
</script>

<div class="notices" aria-live="polite">
  {#each app.notices as n (n.id)}
    <div class="notice" class:error={n.kind === "error"}>{n.text}</div>
  {/each}
</div>

<style>
  .notices { position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%); display: grid; gap: 8px; z-index: 60; }
  .notice { padding: 8px 14px; border-radius: 8px; background: var(--ink); color: var(--paper); box-shadow: 0 8px 24px rgb(0 0 0 / 0.18); }
  .notice.error { background: var(--danger); color: white; }
</style>
