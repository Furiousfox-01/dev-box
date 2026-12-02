<script lang="ts">
  import Copy from '../components/Copy.svelte'
  import { ALGOS, CHARSETS, digest, hmac, randomString, uuid4, uuid7 } from '../lib/hash'
  import { restored, track } from '../lib/session'

  // the HMAC key is a secret, so it is never saved with the session
  const r = restored<{ input: string }>('hash')
  let mode = $state<'hash' | 'make'>('hash')
  let input = $state(r?.input ?? '')
  let key = $state('')
  let file = $state<File | null>(null)
  let upper = $state(false)
  let rows = $state<{ algo: string; v: string }[]>([])
  let err = $state('')
  $effect(() => track('hash', { input }))

  let seq = 0
  $effect(() => {
    const n = ++seq
    const k = key
    const f = file
    const text = input
    ;(async () => {
      try {
        const data: BufferSource = f ? await f.arrayBuffer() : new TextEncoder().encode(text)
        const kb = new TextEncoder().encode(k)
        const out = []
        for (const a of ALGOS) out.push({ algo: k ? `HMAC-${a}` : a, v: k ? await hmac(a, kb, data) : await digest(a, data) })
        if (n === seq) {
          rows = out
          err = ''
        }
      } catch (e) {
        if (n === seq) {
          rows = []
          err = e instanceof Error ? e.message : String(e)
        }
      }
    })()
  })
  const show = (v: string) => (upper ? v.toUpperCase() : v)

  // ---- generators
  let kind = $state<'uuid4' | 'uuid7' | 'random'>('uuid4')
  let count = $state(5)
  let len = $state(24)
  let set = $state('alphanumeric')
  let made = $state('')
  function make() {
    const n = Math.max(1, Math.min(500, count || 1))
    made = Array.from({ length: n }, () => (kind === 'uuid4' ? uuid4() : kind === 'uuid7' ? uuid7() : randomString(Math.max(1, Math.min(512, len || 1)), CHARSETS[set]))).join('\n')
  }
</script>

<div class="toolbar">
  <div class="seg">
    <button class:active={mode === 'hash'} onclick={() => (mode = 'hash')}>hash / HMAC</button>
    <button class:active={mode === 'make'} onclick={() => (mode = 'make')}>UUID & random</button>
  </div>
  {#if mode === 'hash'}
    <label class="chk"><input type="checkbox" bind:checked={upper} /> UPPERCASE hex</label>
    <input class="key" type="text" bind:value={key} spellcheck="false" autocomplete="off" placeholder="HMAC key (optional, not saved)" />
    <label class="btn">
      {file ? file.name : 'choose file…'}
      <input type="file" hidden onchange={(e) => (file = (e.target as HTMLInputElement).files?.[0] ?? null)} />
    </label>
    {#if file}<button class="btn" onclick={() => (file = null)}>✕ file</button>{/if}
  {:else}
    <div class="seg">
      {#each [['uuid4', 'UUID v4'], ['uuid7', 'UUID v7'], ['random', 'random string']] as [v, l]}
        <button class:active={kind === v} onclick={() => (kind = v as typeof kind)}>{l}</button>
      {/each}
    </div>
    <label class="fld" style="flex-direction:row;align-items:center;gap:6px;">count <input class="num" type="number" min="1" max="500" bind:value={count} /></label>
    {#if kind === 'random'}
      <label class="fld" style="flex-direction:row;align-items:center;gap:6px;">length <input class="num" type="number" min="1" max="512" bind:value={len} /></label>
      <select bind:value={set} style="width:auto;">{#each Object.keys(CHARSETS) as c}<option>{c}</option>{/each}</select>
    {/if}
    <button class="btn primary" onclick={make}>generate</button>
  {/if}
</div>

{#if mode === 'hash'}
  <div class="split">
    <div class="pane">
      <div class="pane-label">{file ? `file: ${file.name} (${file.size.toLocaleString()} bytes)` : 'text (UTF-8)'}</div>
      <textarea bind:value={input} spellcheck="false" disabled={!!file} placeholder="text to hash…"></textarea>
      <div class="msgline" class:err={!!err}>{err}</div>
    </div>
    <div class="pane">
      <div class="pane-label">{key ? 'HMAC' : 'digest'}</div>
      <div class="rows">
        {#each rows as row (row.algo)}
          <div class="row">
            <div class="head"><span>{row.algo}</span><span class="grow"></span><Copy text={show(row.v)} /></div>
            <pre>{show(row.v)}</pre>
          </div>
        {/each}
      </div>
    </div>
  </div>
{:else}
  <div class="split">
    <div class="pane">
      <div class="pane-label">output <span class="grow"></span><Copy text={made} /></div>
      <textarea readonly value={made} spellcheck="false" placeholder="press generate…"></textarea>
    </div>
  </div>
{/if}

<style>
  .key { width: 230px; padding: 6px 10px; }
  .num { width: 70px; padding: 6px 8px; background: var(--bg); border: 1px solid var(--border); color: var(--fg); font-family: var(--mono); border-radius: 3px; }
</style>
