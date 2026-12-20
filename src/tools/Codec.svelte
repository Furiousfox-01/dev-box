<script lang="ts">
  import { take, send } from '../lib/ui.svelte'
  import { cleared } from '../lib/toast.svelte'
  import { copy } from '../lib/clipboard'
  import { toBytes, toB64, toHex, toText, b64url, detect, unwrap, type Kind } from '../lib/codec'
  import { restored, track } from '../lib/session'

  type Mode = Kind | 'auto'
  const r = restored<{ input: string; mode: Mode }>('codec')
  let input = $state(r?.input ?? '')
  $effect(() => { const t = take('codec'); if (t !== null) input = t })
  let mode: Mode = $state(r?.mode ?? 'auto')
  let copiedKey = $state('')
  $effect(() => track('codec', { input, mode }))

  const seen = $derived(input ? detect(input) : null)
  const kind: Kind = $derived(mode === 'auto' ? (seen?.kind ?? 'text') : mode)
  /** dot-separated base64url parts: a JWT / JWS (3) or JWE (5); those have their own tabs */
  const token = $derived.by(() => {
    const p = unwrap(input).replace(/^bearer\s+/i, '').split('.')
    return (p.length === 3 || p.length === 5) && p.every((x) => /^[\w-]*$/.test(x)) && p[0].startsWith('eyJ') ? p.length : 0
  })

  const res = $derived.by(() => {
    if (!input) return null
    try {
      const b = toBytes(input, kind)
      const text = toText(b)
      const b64 = toB64(b)
      let json = ''
      if (kind !== 'text' && text && /^\s*[[{]/.test(text)) try { json = JSON.stringify(JSON.parse(text), null, 2) } catch {}
      return {
        err: '',
        bytes: b.length,
        json,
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
    mode = as
  }
</script>

<div class="toolbar">
  <div class="seg">
    <span class="lbl">input is</span>
    {#each ['auto', 'text', 'base64', 'hex'] as k}
      <button class:active={mode === k} onclick={() => (mode = k as Mode)}>{k === 'auto' && mode === 'auto' && seen ? `auto · ${seen.label}` : k}</button>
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
    <div class="msgline" class:err={!!res?.err && !token}>
      {#if token}
        {token === 5 ? 'JWE token' : 'JWT / JWS token'} (dot-separated base64url parts)
        <button class="btn sm" onclick={() => send(token === 5 ? 'keys' : 'jwt', input.trim())}>open in {token === 5 ? 'Keys' : 'JWT'}</button>
      {:else}{res?.err ?? ''}{/if}
    </div>
  </div>
  <div class="pane">
    <div class="pane-label">output</div>
    <div class="outs">
      {#if res?.json}
        <div class="row">
          <div class="head">
            <span>decoded JSON</span>
            <span class="grow"></span>
            <button class="btn sm" class:copied={copiedKey === 'json'} onclick={() => copyRow('json', res.json)}>{copiedKey === 'json' ? 'copied ✓' : 'copy'}</button>
            <button class="btn sm" onclick={() => send('json', res.json)}>open in JSON</button>
          </div>
          <pre>{res.json}</pre>
        </div>
      {/if}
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
