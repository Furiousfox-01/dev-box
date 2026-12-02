<script lang="ts">
  import { cleared } from '../lib/toast.svelte'
  import Copy from '../components/Copy.svelte'
  import { CASES, LINE_OPS, convertCase, counts, linesToArray } from '../lib/text'
  import { restored, track } from '../lib/session'

  const r = restored<{ input: string }>('text')
  let input = $state(r?.input ?? '')
  $effect(() => track('text', { input }))

  const info = $derived(counts(input))
  const arr = $derived(linesToArray(input))
  const apply = (op: string) => (input = LINE_OPS[op](input.split('\n')).join('\n'))
</script>

<div class="toolbar">
  {#each Object.keys(LINE_OPS) as op}
    <button class="btn sm" disabled={!input} onclick={() => apply(op)}>{op}</button>
  {/each}
  <button class="btn sm" onclick={() => (input = cleared(input, (v) => (input = v)))}>clear</button>
  <div style="flex:1"></div>
  <span class="stat"><b>{info.chars}</b> chars · <b>{info.bytes}</b> bytes · <b>{info.words}</b> words · <b>{info.lines}</b> lines</span>
</div>

<div class="split">
  <div class="pane">
    <div class="pane-label">text (case conversion works per line)</div>
    <textarea bind:value={input} spellcheck="false" placeholder="paste text, an identifier, or a list of lines…"></textarea>
  </div>
  <div class="pane">
    <div class="pane-label">lines → array · case</div>
    <div class="rows">
      {#if !input}<p class="hint">Type or paste on the left: every case and the lines → JSON array appear here.</p>{:else}
      <div class="row">
        <div class="head"><span>array</span><span class="grow"></span><Copy text={arr} /></div>
        <pre>{arr}</pre>
      </div>
      {#each Object.keys(CASES) as name (name)}
        {@const v = convertCase(input, name)}
        <div class="row">
          <div class="head"><span>{name}</span><span class="grow"></span><Copy text={v} /><button class="btn sm" disabled={!input} onclick={() => (input = v)}>replace input</button></div>
          <pre>{v}</pre>
        </div>
      {/each}
      {/if}
    </div>
  </div>
</div>

<style>
  .hint { color: var(--fg-dim); padding: 4px 4px; margin: 0; }
</style>
