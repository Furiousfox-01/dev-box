<script lang="ts">
  import type { Tool } from '../lib/tools'
  import { Search, PanelLeftClose, PanelLeftOpen, ShieldCheck } from '@lucide/svelte'

  let {
    tools,
    current,
    onfind,
    rail = $bindable(false),
  }: { tools: Tool[]; current: string; onfind: () => void; rail?: boolean } = $props()

  const cur = $derived(tools.find((t) => t.id === current))
  const groups = $derived.by(() => {
    const g: Record<string, Tool[]> = {}
    for (const t of tools) if (!t.soon) (g[t.group] ??= []).push(t)
    return g
  })
</script>

<aside class:rail>
  <div class="top">
    <div class="brand"><span class="mark" aria-hidden="true">d</span><span class="word">devbox</span></div>
    <button class="icon-btn collapse" onclick={() => (rail = !rail)} aria-label={rail ? 'expand sidebar' : 'collapse sidebar'} title={rail ? 'expand sidebar' : 'collapse sidebar'}>
      {#if rail}<PanelLeftOpen size={16} />{:else}<PanelLeftClose size={16} />{/if}
    </button>
  </div>
  <button class="find" onclick={onfind} aria-label="find a tool" title="find a tool (⌘K)">
    <Search size={14} />
    <span class="cur">{cur?.name}</span>
    <span class="q">Find a tool…</span>
    <kbd>⌘K</kbd>
  </button>
  <nav>
    {#each Object.entries(groups) as [group, items]}
      <div class="grp">{group}</div>
      {#each items as t (t.id)}
        {@const Icon = t.icon}
        <a href={'#' + t.id} class:active={t.id === current} aria-current={t.id === current ? 'page' : undefined} title={rail ? t.name : undefined}>
          <Icon size={16} strokeWidth={1.75} />
          <span class="name">{t.name}</span>
        </a>
      {/each}
    {/each}
  </nav>
  <div class="foot" title="devbox runs entirely in this tab: no network requests, no telemetry">
    <ShieldCheck size={14} />
    <span class="name">Offline · nothing leaves this tab</span>
  </div>
</aside>

<style>
  aside {
    width: 232px;
    flex-shrink: 0;
    background: var(--bg-alt);
    border-right: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    transition: width 0.18s ease;
  }
  .top { display: flex; align-items: center; justify-content: space-between; padding: 14px 10px 10px 16px; }
  .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 15px; letter-spacing: -0.2px; color: var(--fg); }
  .mark {
    width: 24px;
    height: 24px;
    border-radius: 7px;
    display: grid;
    place-items: center;
    background: var(--accent);
    color: var(--accent-fg);
    font-family: var(--mono);
    font-size: 14px;
    font-weight: 800;
    flex-shrink: 0;
  }
  .icon-btn { display: grid; place-items: center; width: 28px; height: 28px; border: none; border-radius: var(--radius-sm); background: none; color: var(--fg-dim); cursor: pointer; }
  .icon-btn:hover { background: var(--bg-hover); color: var(--fg); }
  .find {
    margin: 0 10px 6px;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 32px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    color: var(--fg-dim);
    font: inherit;
    font-size: 12.5px;
    padding: 0 8px 0 10px;
    cursor: pointer;
    text-align: left;
    transition: border-color 0.12s;
  }
  .find:hover { border-color: var(--border-strong); color: var(--fg-bright); }
  .find .cur { display: none; }
  .find .q { flex: 1; }
  kbd { font-family: var(--sans); font-size: 11px; color: var(--fg-dim); background: var(--bg-panel); border: 1px solid var(--border); border-radius: 4px; padding: 0 5px; line-height: 18px; }
  nav { flex: 1; overflow-y: auto; padding: 0 10px 10px; }
  .grp { padding: 16px 8px 6px; font-size: 11px; font-weight: 600; letter-spacing: 0.3px; color: var(--fg-dim); white-space: nowrap; }
  a {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 32px;
    padding: 0 10px;
    margin-bottom: 1px;
    border-radius: var(--radius-sm);
    color: var(--fg-bright);
    text-decoration: none;
    font-weight: 500;
    white-space: nowrap;
    transition: background 0.12s, color 0.12s;
  }
  a :global(svg) { color: var(--fg-dim); flex-shrink: 0; transition: color 0.12s; }
  a:hover { background: var(--bg-hover); color: var(--fg); }
  a.active { background: var(--accent-soft); color: var(--fg); }
  a.active :global(svg) { color: var(--accent); }
  .name { overflow: hidden; text-overflow: ellipsis; }
  .foot { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--border); color: var(--fg-dim); font-size: 11.5px; white-space: nowrap; }
  .foot :global(svg) { color: var(--green); flex-shrink: 0; }

  /* collapsed: an icon rail */
  aside.rail { width: 60px; }
  .rail .top { flex-direction: column; gap: 8px; padding: 14px 0 10px; }
  .rail .word, .rail .name, .rail .q, .rail kbd { display: none; }
  .rail .find { margin: 0 12px 6px; justify-content: center; padding: 0; }
  .rail .grp { height: 0; overflow: hidden; border-top: 1px solid var(--border); margin: 8px 6px; padding: 0; }
  .rail a { justify-content: center; padding: 0; }
  .rail .foot { justify-content: center; padding: 12px 0; }

  /* phone: a top bar whose search button is the tool picker */
  @media (max-width: 720px) {
    aside, aside.rail { width: auto; flex-direction: row; align-items: center; border-right: none; border-bottom: 1px solid var(--border); }
    nav, .foot, .collapse { display: none; }
    .top { padding: 8px 4px 8px 12px; flex-direction: row; }
    .word { display: none; }
    .find { flex: 1; margin: 8px 10px 8px 4px; height: 40px; justify-content: flex-start !important; padding: 0 12px !important; }
    .find .cur { display: inline; color: var(--fg); font-weight: 600; flex: 1; }
    .find .q, .find kbd { display: none; }
  }
</style>
