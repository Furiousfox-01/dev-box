<script lang="ts">
  import type { Tool } from '../lib/tools'
  import { rank } from '../lib/find'
  import { Search } from '@lucide/svelte'

  let { tools, onpick, onclose }: { tools: Tool[]; onpick: (id: string) => void; onclose: () => void } = $props()

  let q = $state('')
  let i = $state(0)
  let inp: HTMLInputElement
  // autofocus is unreliable on inserted nodes (another field may hold focus), so take it explicitly
  $effect(() => inp.focus())
  const hits = $derived(rank(tools, q))
  $effect(() => {
    q
    i = 0
  })

  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') i = Math.min(i + 1, hits.length - 1)
    else if (e.key === 'ArrowUp') i = Math.max(i - 1, 0)
    else if (e.key === 'Enter' && hits[i]) onpick(hits[i].id)
    else if (e.key === 'Escape') onclose()
    else return
    e.preventDefault()
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="scrim" onclick={onclose}>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="box" role="dialog" aria-modal="true" aria-label="find a tool" tabindex="-1" onclick={(e) => e.stopPropagation()}>
    <div class="q"><Search size={16} /><input type="text" bind:this={inp} placeholder="jump to a tool…" bind:value={q} onkeydown={key} aria-label="tool name" /></div>
    <ul role="listbox" aria-label="tools">
      {#each hits as t, n (t.id)}
        {@const Icon = t.icon}
        <li role="option" aria-selected={n === i}>
          <button class:on={n === i} onclick={() => onpick(t.id)} onmouseenter={() => (i = n)}>
            <span class="ico"><Icon size={16} strokeWidth={1.75} /></span>
            <span class="name">{t.name}</span>
            <span class="desc">{t.desc}</span>
          </button>
        </li>
      {:else}
        <li class="none">no tool matches “{q}”</li>
      {/each}
    </ul>
    <div class="keys">↑↓ choose · Enter open · ⌘\ full view · Esc close</div>
  </div>
</div>

<style>
  .scrim { position: fixed; inset: 0; z-index: 60; background: #0000008c; display: flex; justify-content: center; align-items: flex-start; padding-top: 14vh; animation: fade 0.12s ease-out; }
  @keyframes fade { from { opacity: 0; } }
  .box { width: min(600px, 94vw); background: var(--bg-panel); border: 1px solid var(--border-strong); border-radius: 12px; box-shadow: var(--shadow); overflow: hidden; animation: pop 0.14s ease-out; }
  @keyframes pop { from { opacity: 0; transform: translateY(-6px) scale(0.99); } }
  .q { display: flex; align-items: center; gap: 10px; padding: 0 16px; border-bottom: 1px solid var(--border); color: var(--fg-dim); }
  .q input { flex: 1; height: 52px; border: none; background: transparent; padding: 0; font-size: 15px; font-family: var(--sans); }
  .q input:focus, .q input:hover { box-shadow: none; border: none; }
  ul { list-style: none; margin: 0; padding: 6px; max-height: 52vh; overflow: auto; }
  button { width: 100%; display: flex; align-items: center; gap: 12px; height: 40px; padding: 0 10px; background: none; border: none; border-radius: 8px; color: var(--fg-bright); font: inherit; text-align: left; cursor: pointer; }
  button.on { background: var(--accent-soft); color: var(--fg); }
  .ico { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 6px; background: var(--surface-2); color: var(--fg-dim); flex-shrink: 0; }
  button.on .ico { color: var(--accent); }
  .name { font-weight: 600; white-space: nowrap; min-width: 140px; }
  .desc { color: var(--fg-dim); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .none { padding: 14px 12px; color: var(--fg-dim); }
  .keys { border-top: 1px solid var(--border); padding: 8px 16px; font-size: 11.5px; color: var(--fg-dim); }
</style>
