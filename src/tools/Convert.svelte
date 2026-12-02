<script lang="ts">
  import { cleared } from '../lib/toast.svelte'
  import Copy from '../components/Copy.svelte'
  import { download } from '../lib/logs'
  import { FMTS, convert, detect, type Fmt } from '../lib/convert'
  import { restored, track } from '../lib/session'

  const r = restored<{ input: string; from: string; to: Fmt; indent: string }>('convert')
  let input = $state(r?.input ?? '')
  let from = $state<'auto' | Fmt>((r?.from as Fmt) ?? 'auto')
  let to = $state<Fmt>(r?.to ?? 'yaml')
  let indent = $state(r?.indent ?? '2')
  $effect(() => track('convert', { input, from, to, indent }))

  const src = $derived<Fmt>(from === 'auto' ? detect(input) : from)
  const res = $derived.by(() => {
    if (!input.trim()) return { out: '', err: '' }
    try {
      return { out: convert(input, src, to, +indent), err: '' }
    } catch (e) {
      return { out: '', err: e instanceof Error ? e.message : String(e) }
    }
  })

  // output becomes the input, so chains like yaml -> json -> toml take two clicks
  function swap() {
    if (!res.out) return
    input = res.out
    from = 'auto' // stays auto so the next paste is detected, not forced into the old format
    to = src
  }
  const sample = () => (input = 'name: devbox\nversion: 3.4.1\nserver:\n  port: 8080\n  hosts: [a.example.com, b.example.com]\ntags:\n  - dev\n  - tools\n')
</script>

<div class="toolbar">
  <div class="seg">
    <span class="lbl">from</span>
    {#each ['auto', ...FMTS] as f}
      <button class:active={from === f} onclick={() => (from = f as 'auto' | Fmt)}>{f}</button>
    {/each}
  </div>
  <span class="stat">→</span>
  <div class="seg">
    <span class="lbl">to</span>
    {#each FMTS as f}
      <button class:active={to === f} onclick={() => (to = f)}>{f}</button>
    {/each}
  </div>
  <label class="fld" style="flex-direction:row;align-items:center;gap:6px;">
    indent
    <select bind:value={indent} style="width:auto;">
      <option value="2">2</option>
      <option value="4">4</option>
      <option value="0" disabled={to !== 'json'}>minify</option>
    </select>
  </label>
  <button class="btn" onclick={sample}>sample</button>
  <button class="btn" onclick={() => (input = cleared(input, (v) => (input = v)))}>clear</button>
  <div style="flex:1"></div>
  <span class="stat">{#if input.trim()}read as <b>{src}</b>{/if}</span>
  <button class="btn" disabled={!res.out} onclick={swap} title="use the output as the input and flip the formats">use as input</button>
  <button class="btn" disabled={!res.out} onclick={() => download(res.out, 'text/plain', 'converted.' + to)}>save .{to}</button>
  <Copy text={res.out} cls="btn primary" />
</div>

<div class="split">
  <div class="pane">
    <div class="pane-label">input</div>
    <textarea bind:value={input} spellcheck="false" placeholder="paste JSON, YAML or TOML…"></textarea>
    <div class="msgline" class:err={!!res.err}>{res.err}</div>
  </div>
  <div class="pane">
    <div class="pane-label">output · {to}</div>
    <pre class="out">{res.out}</pre>
  </div>
</div>
