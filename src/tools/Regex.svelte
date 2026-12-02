<script lang="ts">
  import { show } from '../lib/toast.svelte'
  import Copy from '../components/Copy.svelte'
  import { run, replace, highlight } from '../lib/regex'
  import { restored, track } from '../lib/session'

  const FLAGS = [['g', 'global'], ['i', 'ignore case'], ['m', 'multiline'], ['s', 'dot matches newline'], ['u', 'unicode']] as const
  const r = restored<{ pattern: string; flags: string; text: string; rep: string }>('regex')
  let pattern = $state(r?.pattern ?? '')
  let flags = $state(r?.flags ?? 'g')
  let text = $state(r?.text ?? '')
  let rep = $state(r?.rep ?? '')
  $effect(() => track('regex', { pattern, flags, text, rep }))

  const toggle = (f: string) => (flags = flags.includes(f) ? flags.replace(f, '') : flags + f)
  const res = $derived(run(pattern, flags, text))
  const matches = $derived(res.ok ? res.matches : [])
  const replaced = $derived(pattern && res.ok ? replace(pattern, flags, text, rep) : '')
  const sample = () => {
    pattern = '(?<user>[\\w.]+)@(?<host>[\\w.-]+\\.\\w+)'
    flags = 'gi'
    text = 'Contact: dev.team@example.com, ops@internal.example.org\nNot an address: foo@bar'
    rep = '$<user> at $<host>'
  }
</script>

<div class="toolbar">
  <span class="slash">/</span>
  <input class="pat" type="text" bind:value={pattern} spellcheck="false" placeholder="pattern" />
  <span class="slash">/</span>
  <div class="seg">
    {#each FLAGS as [f, t]}
      <button class:active={flags.includes(f)} title={t} onclick={() => toggle(f)}>{f}</button>
    {/each}
  </div>
  <button class="btn" onclick={sample}>sample</button>
  <button class="btn" onclick={() => { const p = [pattern, text, rep]; pattern = ''; text = ''; rep = ''; if (p.some(Boolean)) show('input cleared', () => ([pattern, text, rep] = p)) }}>clear</button>
  <div style="flex:1"></div>
  <span class="stat">{#if res.ok && pattern}<b>{matches.length}</b>{res.truncated ? '+' : ''} match{matches.length === 1 ? '' : 'es'}{/if}</span>
</div>

<div class="split">
  <div class="pane">
    <div class="pane-label">test text</div>
    <textarea bind:value={text} spellcheck="false" placeholder="text to test against…"></textarea>
    <div class="msgline" class:err={!res.ok}>{res.ok ? '' : res.err}</div>
  </div>
  <div class="pane">
    <div class="pane-label">matches</div>
    <pre class="hl">{@html highlight(text, matches)}</pre>
    <div class="pane-label">groups</div>
    <div class="list">
      {#each matches.slice(0, 100) as m, i}
        <div class="m">
          <span class="n">#{i + 1}</span> <span class="v">{JSON.stringify(m.text)}</span> <span class="at">@{m.index}</span>
          {#each m.groups as g, gi}<span class="g">${gi + 1}={g === undefined ? '∅' : JSON.stringify(g)}</span>{/each}
          {#each Object.entries(m.named) as [k, v]}<span class="g">{k}={JSON.stringify(v)}</span>{/each}
        </div>
      {/each}
      {#if matches.length > 100}<div class="m dim">…{matches.length - 100} more</div>{/if}
    </div>
    <div class="pane-label">replace with <input class="rep" type="text" bind:value={rep} spellcheck="false" placeholder="$1, $&amp;, $&lt;name&gt;" /><span class="grow"></span><Copy text={replaced} /></div>
    <pre class="rout">{replaced}</pre>
  </div>
</div>

<style>
  .slash { color: var(--fg-dim); font-size: 16px; }
  .pat { flex: 1; min-width: 200px; padding: 6px 10px; }
  .hl { flex: 1.2; min-height: 0; margin: 0; padding: 12px; overflow: auto; white-space: pre-wrap; word-break: break-word; line-height: 1.5; }
  .hl :global(mark) { color: inherit; border-radius: 2px; }
  .hl :global(.m0) { background: color-mix(in srgb, var(--accent) 35%, transparent); }
  .hl :global(.m1) { background: color-mix(in srgb, var(--accent2) 35%, transparent); }
  .list { flex: 1; min-height: 0; overflow: auto; padding: 6px 12px; font-size: 12px; }
  .m { padding: 2px 0; }
  .n { color: var(--fg-dim); }
  .v { color: var(--green); }
  .at, .dim { color: var(--fg-dim); }
  .g { color: var(--cyan); margin-left: 10px; }
  .rep { flex: 1; padding: 3px 8px; font-size: 12px; text-transform: none; letter-spacing: 0; }
  .rout { flex: 0.8; min-height: 0; margin: 0; padding: 12px; overflow: auto; white-space: pre-wrap; word-break: break-word; line-height: 1.5; color: var(--green); }
</style>
