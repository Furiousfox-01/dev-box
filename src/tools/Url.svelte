<script lang="ts">
  import { take } from '../lib/ui.svelte'
  import { show } from '../lib/toast.svelte'
  import Copy from '../components/Copy.svelte'
  import { parseUrl, withParams, enc, dec } from '../lib/url'
  import { restored, track } from '../lib/session'

  const r = restored<{ input: string; side: string }>('url')
  let input = $state(r?.input ?? '')
  $effect(() => { const t = take('url'); if (t !== null) input = t })
  let side = $state(r?.side ?? '')
  $effect(() => track('url', { input, side }))

  const res = $derived.by(() => {
    if (!input.trim()) return { p: null, err: '' }
    try {
      return { p: parseUrl(input), err: '' }
    } catch (e) {
      return { p: null, err: e instanceof Error ? e.message : String(e) }
    }
  })
  const params = $derived(res.p?.params ?? [])

  // editing a row rewrites the URL, which re-derives the rows
  const edit = (i: number, col: 0 | 1, v: string) => (input = withParams(input, params.map((p, j) => (j === i ? (col ? [p[0], v] : [v, p[1]]) : p)) as [string, string][]))
  const del = (i: number) => (input = withParams(input, params.filter((_, j) => j !== i)))
  const add = () => (input = withParams(input || 'https://example.com/', [...params, ['', '']]))

  const decoded = $derived.by(() => {
    try {
      return { v: dec(side), err: '' }
    } catch (e) {
      return { v: '', err: e instanceof Error ? e.message : String(e) }
    }
  })
  const sample = () => (input = 'https://user:pw@api.example.com:8443/v1/search?q=hello%20world&tag=a&tag=b&redirect=https%3A%2F%2Fexample.com%2Fcb#results')
</script>

<div class="toolbar">
  <button class="btn" onclick={sample}>sample</button>
  <button class="btn" onclick={() => { const p = [input, side]; input = ''; side = ''; if (p.some(Boolean)) show('input cleared', () => ([input, side] = p)) }}>clear</button>
  <div style="flex:1"></div>
  <span class="stat">paste a URL or a bare query string · edit params on the right</span>
  <Copy text={input.trim()} cls="btn primary" label="copy URL" />
</div>

<div class="split">
  <div class="pane">
    <div class="pane-label">URL</div>
    <textarea bind:value={input} spellcheck="false" placeholder="https://example.com/path?a=1&b=2"></textarea>
    <div class="msgline" class:err={!!res.err}>{res.err}</div>
    <div class="pane-label">encode / decode text</div>
    <textarea class="side" bind:value={side} spellcheck="false" placeholder="text or %-escaped text"></textarea>
    <div class="rows short">
      <div class="row"><div class="head"><span>encodeURIComponent</span><span class="grow"></span><Copy text={enc(side)} /></div><pre>{enc(side)}</pre></div>
      <div class="row"><div class="head"><span>decodeURIComponent</span><span class="grow"></span><Copy text={decoded.v} /></div><pre class:bad={!!decoded.err}>{decoded.err || decoded.v}</pre></div>
    </div>
  </div>
  <div class="pane">
    <div class="pane-label">parts</div>
    <table class="kv">
      <tbody>{#each res.p?.parts ?? [] as [k, v]}<tr><td class="k">{k}</td><td class="v">{v}</td></tr>{/each}</tbody>
    </table>
    <div class="pane-label">query params ({params.length}) <span class="grow"></span><button class="btn sm" onclick={add}>+ add</button></div>
    <div class="rows">
      <table class="kv">
        <tbody>
          {#each params as [k, v], i (i)}
            <tr>
              <td><input type="text" value={k} spellcheck="false" oninput={(e) => edit(i, 0, e.currentTarget.value)} /></td>
              <td><input type="text" value={v} spellcheck="false" oninput={(e) => edit(i, 1, e.currentTarget.value)} /></td>
              <td class="x"><button class="btn sm" onclick={() => del(i)}>✕</button></td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </div>
</div>

<style>
  .side { flex: 0 0 90px !important; border-top: none; }
  .short { flex: 0 0 auto; border-top: 1px solid var(--border); }
  .short pre { max-height: 90px; overflow: auto; }
  .bad { color: var(--red) !important; }
  .kv { width: 100%; border-collapse: collapse; }
  .kv td { padding: 3px 8px; vertical-align: middle; }
  .kv td.k { color: var(--fg-dim); width: 90px; padding-left: 12px; }
  .kv td.v { color: var(--green); word-break: break-all; }
  .kv input { width: 100%; padding: 5px 8px; }
  .kv td.x { width: 40px; }
</style>
