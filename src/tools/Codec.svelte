<script lang="ts">
  import { take } from '../lib/ui.svelte'
  import { cleared } from '../lib/toast.svelte'
  import { copy } from '../lib/clipboard'
  import { toBytes, toB64, toHex, toText, b64url, type Kind } from '../lib/codec'
  import { restored, track } from '../lib/session'

  const r = restored<{ input: string; kind: Kind }>('codec')
  let input = $state(r?.input ?? '')
  $effect(() => { const t = take('codec'); if (t !== null) input = t })
  let kind: Kind = $state(r?.kind ?? 'text')
  let copiedKey = $state('')
  $effect(() => track('codec', { input, kind }))

  const res = $derived.by(() => {
    if (!input) return null
    try {
      const b = toBytes(input, kind)
      const text = toText(b)
      const b64 = toB64(b)
      return {
        err: '',
        bytes: b.length,
        rows: [
          { k: 'text', v: text ?? '', note: text === null ? 'not valid UTF-8' : '', as: 'text' as Kind },
          { k: 'base64', v: b64, note: '', as: 'base64' as Kind },
          { k: 'base64url', v: b64url(b64), note: '', as: 'base64' as Kind },
          { k: 'hex', v: toHex(b), note: '', as: 'hex' as Kind },
        ].filter((x) => x.k !== kind),
      }
    } catch (e) {
      return { err: e instanceof Error ? e.message : String(e), bytes: 0, rows: [] }
    }
  })

  async function copyRow(k: string, v: string) {
    if (await copy(v)) {
      copiedKey = k
      setTimeout(() => (copiedKey = ''), 1200)
    }
  }
  function useAsInput(v: string, as: Kind) {
    input = v
    kind = as
  }
</script>

<div class="toolbar">
  <div class="seg">
    <span class="lbl">input is</span>
    {#each ['text', 'base64', 'hex'] as k}
      <button class:active={kind === k} onclick={() => (kind = k as Kind)}>{k}</button>
    {/each}
  </div>
  <button class="btn" onclick={() => (input = 'héllo ✓ devbox')}>sample</button>
  <button class="btn" onclick={() => (input = cleared(input, (v) => (input = v)))}>clear</button>
  <div style="flex:1"></div>
  <span class="stat">{#if res && !res.err}<b>{res.bytes}</b> bytes{/if}</span>
</div>

<div class="split">
  <div class="pane">
    <div class="pane-label">input</div>
    <textarea bind:value={input} spellcheck="false" placeholder="paste text, base64 / base64url, or hex (0x / spaces / colons ok)…"></textarea>
    <div class="msgline" class:err={!!res?.err}>{res?.err ?? ''}</div>
  </div>
  <div class="pane">
    <div class="pane-label">output</div>
    <div class="outs">
      {#each res?.rows ?? [] as row (row.k)}
        <div class="row">
          <div class="head">
            <span>{row.k}{#if row.note} · <span class="warn">{row.note}</span>{/if}</span>
            <span class="grow"></span>
            <button class="btn sm" class:copied={copiedKey === row.k} disabled={!row.v} onclick={() => copyRow(row.k, row.v)}>{copiedKey === row.k ? 'copied ✓' : 'copy'}</button>
            <button class="btn sm" disabled={!row.v} onclick={() => useAsInput(row.v, row.as)} title="make this the input">↰ use</button>
          </div>
          <pre>{row.v}</pre>
        </div>
      {/each}
    </div>
  </div>
</div>

<style>
  .outs { flex: 1; overflow: auto; }
  .row { border-bottom: 1px solid var(--border); }
  .head { display: flex; align-items: center; gap: 6px; padding: 6px 12px; color: var(--fg-dim); font-size: 12px; font-weight: 600; }
  .grow { flex: 1; }
  .sm { padding: 2px 8px; font-size: 11px; text-transform: none; }
  .warn { color: var(--yellow); text-transform: none; }
  pre { margin: 0; padding: 4px 12px 12px; white-space: pre-wrap; word-break: break-all; line-height: 1.5; color: var(--green); }
</style>
