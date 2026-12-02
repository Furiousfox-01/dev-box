<script lang="ts">
  import { take, send } from '../lib/ui.svelte'
  import { timestampIn, relative } from '../lib/time'
  import { cleared, show } from '../lib/toast.svelte'
  import { copy } from '../lib/clipboard'
  import { download } from '../lib/logs'
  import { describeError, sortKeys, colorize, stats, unsafeNumbers } from '../lib/json'
  import { flatten, containers, search, ancestors, simplePath, at, jqPath, idOf, decodeNested, type Row } from '../lib/jsonTree'
  import { runJq } from '../lib/jq'
  import { restored, track } from '../lib/session'
  import { ChevronRight, Copy, Link2, Crosshair, ChevronUp, ChevronDown, Search, Clock } from '@lucide/svelte'

  type View = 'tree' | 'text'
  const r = restored<{ text: string; indent: string; sorted: boolean; path: string; view: View; nested: boolean }>('json')
  let text = $state(r?.text ?? '')
  $effect(() => { const t = take('json'); if (t !== null) text = t })
  let indent = $state(r?.indent ?? '2')
  let sorted = $state(r?.sorted ?? false)
  let path = $state(r?.path ?? '')
  let view: View = $state(r?.view ?? 'tree')
  let nested = $state(r?.nested ?? false)
  let minified = $state(false)
  let copyLabel = $state('copy')
  $effect(() => track('json', { text, indent, sorted, path, view, nested }))

  const parsed = $derived.by(() => {
    if (!text.trim()) return { ok: false as const, empty: true, err: '' }
    try {
      return { ok: true as const, value: JSON.parse(text) as unknown }
    } catch (e) {
      return { ok: false as const, empty: false, err: describeError(e, text) }
    }
  })

  // the document as shown: optional nested-string decoding, then sorting
  const doc = $derived.by(() => {
    if (!parsed.ok) return { v: undefined as unknown, marks: new WeakSet<object>() }
    const marks = new WeakSet<object>()
    let v = nested ? decodeNested(parsed.value, marks) : parsed.value
    if (sorted) v = sortKeys(v)
    return { v, marks }
  })

  // filter: a plain path resolves instantly; anything else runs real jq (loaded on first use)
  const segs = $derived(simplePath(path))
  let jqRes = $state<{ q: string; v?: unknown; err?: string } | null>(null)
  $effect(() => {
    const q = path.trim()
    const v = doc.v
    if (!q || segs || v === undefined) return
    const h = setTimeout(async () => {
      try {
        const lines = (await runJq([v], q)).split('\n').filter(Boolean).map((l) => JSON.parse(l))
        jqRes = { q, v: lines.length === 1 ? lines[0] : lines }
      } catch (e) {
        jqRes = { q, err: (e as Error).message }
      }
    }, 250)
    return () => clearTimeout(h)
  })
  const result = $derived.by((): { v?: unknown; err?: string; pending?: boolean } => {
    if (!parsed.ok) return {}
    const q = path.trim()
    if (!q) return { v: doc.v }
    if (segs) { const v = at(doc.v, segs); return v === undefined ? { err: 'path not found' } : { v } }
    return jqRes?.q === q ? jqRes : { pending: true }
  })
  const has = $derived(result.v !== undefined)

  const shown = $derived(has ? (JSON.stringify(result.v, null, minified ? 0 : indent === 'tab' ? '\t' : +indent) ?? '') : '')
  const info = $derived(parsed.ok ? stats(parsed.value) : null)
  const unsafe = $derived(parsed.ok ? unsafeNumbers(text) : [])
  // the whole input is a JSON string holding JSON ("{\"a\":1}"): offer to unwrap it
  const wrapped = $derived.by(() => {
    if (!parsed.ok || typeof parsed.value !== 'string') return null
    try { const v = JSON.parse(parsed.value); return v && typeof v === 'object' ? v : null } catch { return null }
  })

  /* ---------- tree ---------- */
  let now = $state(Date.now())
  $effect(() => { const t = setInterval(() => (now = Date.now()), 30_000); return () => clearInterval(t) })
  const stamp = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'long' }) + '\n' + new Date(ms).toISOString() + ' UTC\nclick to open in Time'
  let open = $state(new Set<string>())
  let lim = $state(2000)
  $effect(() => { open = containers(result.v, 2); lim = 2000 }) // a new document opens two levels deep
  let q = $state('')
  let hi = $state(0)
  let sel: string | null = $state(null)
  let treeEl: HTMLDivElement | undefined = $state()
  const hits = $derived(has && q.trim() ? search(result.v, q.trim()) : [])
  const hitIds = $derived(new Set(hits.map(idOf)))
  $effect(() => { void hits; hi = 0 })
  const shownOpen = $derived.by(() => {
    if (!hits.length) return open
    const s = new Set(open)
    for (const h of hits.slice(0, 500)) for (const a of ancestors(h)) s.add(a)
    return s
  })
  const rows = $derived(has ? flatten(result.v, shownOpen, doc.marks) : [])
  const cur = $derived(hits.length ? idOf(hits[hi]) : null)
  const selRow = $derived(rows.find((x) => x.id === sel) ?? null)

  function reveal(id: string | null) {
    if (!id) return
    requestAnimationFrame(() => treeEl?.querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }))
  }
  $effect(() => reveal(cur))

  function toggle(row: Row, force?: boolean) {
    if (row.kind !== 'object' && row.kind !== 'array') return
    const n = new Set(shownOpen)
    if (force ?? !row.open) n.add(row.id)
    else n.delete(row.id)
    open = n // ponytail: while searching, ancestors of matches stay open; clear the search to fold them
  }
  const depth = (d: number) => (open = containers(result.v, d))
  function step(d: number) {
    if (hits.length) hi = (hi + d + hits.length) % hits.length
  }

  function keys(e: KeyboardEvent) {
    if (!rows.length) return
    const i = Math.max(0, rows.findIndex((x) => x.id === sel))
    const row = rows[i]
    let next: Row | undefined
    if (e.key === 'ArrowDown') next = rows[Math.min(rows.length - 1, sel ? i + 1 : 0)]
    else if (e.key === 'ArrowUp') next = rows[Math.max(0, i - 1)]
    else if (e.key === 'ArrowRight') { if (row.size && !row.open) toggle(row, true); else next = rows[i + 1] }
    else if (e.key === 'ArrowLeft') {
      if (row.open) toggle(row, false)
      else next = rows.find((x) => x.id === idOf(row.segs.slice(0, -1)))
    } else if (e.key === 'Enter' || e.key === ' ') toggle(row)
    else if ((e.metaKey || e.ctrlKey) && e.key === 'c' && !getSelection()?.toString()) copyValue(row)
    else return
    e.preventDefault()
    if (next) { sel = next.id; reveal(next.id) }
  }

  const valueText = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v, null, 2))
  async function copyValue(row: Row) { if (await copy(valueText(row.value))) show('value copied') }
  async function copyPath(row: Row) { const p = jqPath(row.segs); if (await copy(p)) show('copied ' + p) }
  function focus(row: Row) {
    path = segs ? jqPath([...segs, ...row.segs]) : path.trim() + ' | ' + jqPath(row.segs)
    sel = null
  }

  // one-line summary of a collapsed container
  function preview(row: Row): string {
    const v = row.value as Record<string, unknown>
    const ks = row.kind === 'array' ? [] : Object.keys(v)
    const body = row.kind === 'array'
      ? (v as unknown as unknown[]).slice(0, 4).map((x) => (x && typeof x === 'object' ? (Array.isArray(x) ? '[…]' : '{…}') : JSON.stringify(x))).join(', ')
      : ks.slice(0, 4).join(', ')
    const more = row.size > 4 ? ', …' : ''
    return row.kind === 'array' ? `[${body}${more}]` : `{${body}${more}}`
  }
  const prim = (row: Row) => {
    const s = row.kind === 'string' ? JSON.stringify(row.value) : String(row.value)
    return s.length > 240 ? s.slice(0, 240) + '…"' : s
  }
  // split `s` around the search term for highlighting
  function parts(s: string): [string, string, string] {
    const n = q.trim().toLowerCase()
    const i = n ? s.toLowerCase().indexOf(n) : -1
    return i < 0 ? [s, '', ''] : [s.slice(0, i), s.slice(i, i + n.length), s.slice(i + n.length)]
  }
  const count = (row: Row) => (row.kind === 'array' ? `${row.size} item${row.size === 1 ? '' : 's'}` : `${row.size} key${row.size === 1 ? '' : 's'}`)

  /* ---------- actions ---------- */
  async function doCopy() {
    copyLabel = (await copy(shown)) ? 'copied ✓' : 'failed'
    setTimeout(() => (copyLabel = 'copy'), 1200)
  }
  async function act(a: string) {
    if (!has) return
    if (a === 'min') { if (await copy(JSON.stringify(result.v))) show('minified JSON copied') }
    else if (a === 'esc') { if (await copy(JSON.stringify(JSON.stringify(result.v)))) show('copied as an escaped JSON string') }
    else if (a === 'save') download(JSON.stringify(result.v, null, 2), 'application/json', 'data.json')
    else if (a === 'nested') { const p = text; text = JSON.stringify(decodeNested(parsed.ok ? parsed.value : null, new WeakSet()), null, 2); show('nested JSON strings decoded into the input', () => (text = p)) }
  }
  function apply() { if (shown) text = shown }
  function unwrap() { const p = text; text = JSON.stringify(wrapped, null, 2); show('JSON string unwrapped', () => (text = p)) }
  function sample() {
    text = JSON.stringify({
      order_id: 'ord_8F2K19QX', status: 'CHARGED', amount: 1499.0, currency: 'INR',
      created_at: new Date(Date.now() - 3 * 3600e3).toISOString(), expires_at: Math.floor(Date.now() / 1000) + 2 * 86400,
      customer: { id: 'cust_42', email: 'dev@example.com', saved_cards: 2 },
      txns: [
        { txn_id: 'txn_01JD7Q4M2V9K', gateway: 'RUPAY', status: 'AUTHENTICATION_FAILED', error: '{"errCode":"NTS_503","errMessage":"Failed reading: not a valid json value"}' },
        { txn_id: 'txn_01JD7Q5B8T2C', gateway: 'HDFC', status: 'CHARGED', latency_ms: 281 },
      ],
      refunds: [], metadata: { udf1: null, retry: true },
    })
  }
</script>

<div class="toolbar">
  <button class="btn" onclick={sample}>sample</button>
  <button class="btn" onclick={() => (text = cleared(text, (v) => (text = v)))}>clear</button>
  <input class="path" type="text" bind:value={path} spellcheck="false" placeholder="filter: .a.b[0] or a jq query" title="a path (.a.b[0], $.a.b, a.0.b) or any jq filter" />
  <label class="chk"><input type="checkbox" bind:checked={sorted} /> sort keys</label>
  <label class="chk" title="show strings that contain JSON as expandable objects"><input type="checkbox" bind:checked={nested} /> decode nested JSON</label>
  <div style="flex:1"></div>
  <span class="stat">
    {#if parsed.ok && info}<span class="good">valid</span> · <b>{info.keys}</b> keys · depth <b>{info.depth}</b>{/if}
  </span>
  <select aria-label="more actions" style="width:auto;" disabled={!has} value="" onchange={(ev) => { const a = ev.currentTarget.value; ev.currentTarget.value = ''; act(a) }}>
    <option value="">more</option>
    <option value="min">copy minified</option>
    <option value="esc">copy escaped</option>
    <option value="nested">unnest input</option>
    <option value="save">save .json</option>
  </select>
  <button class="btn" disabled={!shown || !!unsafe.length} onclick={apply} title={unsafe.length ? 'disabled: it would overwrite big numbers with rounded ones' : 'replace the input with this output'}>use as input</button>
  <button class="btn primary" disabled={!shown} onclick={doCopy}>{copyLabel}</button>
</div>

<div class="split">
  <div class="pane">
    <div class="pane-label">input</div>
    <textarea bind:value={text} spellcheck="false" placeholder="paste JSON…"></textarea>
    {#if wrapped}
      <div class="msgline">This is a JSON string holding JSON. <button class="btn sm primary" onclick={unwrap}>unwrap it</button></div>
    {:else}
      <div class="msgline" class:err={!parsed.ok && !parsed.empty} class:warn={!!unsafe.length}>{parsed.ok ? (unsafe.length ? `⚠ ${unsafe[0]}${unsafe.length > 1 ? ` (+${unsafe.length - 1} more)` : ''} is beyond 2^53: the output is rounded. Keep the original.` : '') : parsed.empty ? '' : parsed.err}</div>
    {/if}
  </div>
  <div class="pane">
    <div class="pane-label">
      output{path.trim() ? ' · ' + path.trim() : ''}
      <span class="grow"></span>
      <div class="seg sm">
        <button class:active={view === 'tree'} onclick={() => (view = 'tree')}>tree</button>
        <button class:active={view === 'text'} onclick={() => (view = 'text')}>text</button>
      </div>
    </div>
    {#if view === 'tree'}
      <div class="jt-bar">
        <label class="jt-find">
          <Search size={13} />
          <input type="text" bind:value={q} spellcheck="false" placeholder="find keys & values" onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1) } }} />
          {#if q.trim()}<span class="jt-n">{hits.length ? hi + 1 : 0}/{hits.length}{hits.length >= 5000 ? '+' : ''}</span>{/if}
        </label>
        <button class="icon" disabled={!hits.length} onclick={() => step(-1)} aria-label="previous match" title="previous match (⇧Enter)"><ChevronUp size={14} /></button>
        <button class="icon" disabled={!hits.length} onclick={() => step(1)} aria-label="next match" title="next match (Enter)"><ChevronDown size={14} /></button>
        <span class="grow"></span>
        <span class="jt-lbl">depth</span>
        <div class="seg sm" role="group" aria-label="expand to depth">
          <button onclick={() => (open = new Set())} title="collapse all">0</button>
          {#each [1, 2, 3] as d}<button onclick={() => depth(d)} title="open {d} level{d > 1 ? 's' : ''}">{d}</button>{/each}
          <button onclick={() => depth(Infinity)} title="expand everything">all</button>
        </div>
      </div>
    {:else}
      <div class="jt-bar">
        <div class="seg sm">
          <button class:active={!minified} onclick={() => (minified = false)}>pretty</button>
          <button class:active={minified} onclick={() => (minified = true)}>minify</button>
        </div>
        <select bind:value={indent} disabled={minified} aria-label="indent" style="width:auto;">
          <option value="2">2 spaces</option>
          <option value="4">4 spaces</option>
          <option value="tab">tab</option>
        </select>
        <span class="grow"></span>
        {#if shown}<span class="stat">{shown.length.toLocaleString()} chars</span>{/if}
      </div>
    {/if}

    {#if !has}
      <pre class="out dim">{result.err ?? (result.pending ? 'running jq…' : '')}</pre>
    {:else if view === 'text'}
      <pre class="out">{@html colorize(shown)}</pre>
    {:else}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div class="jt" bind:this={treeEl} tabindex="0" role="tree" aria-label="JSON tree" onkeydown={keys}>
        {#each rows.slice(0, lim) as row (row.id)}
          {@const box = row.kind === 'object' || row.kind === 'array'}
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <div
            class="jr"
            class:sel={sel === row.id}
            class:hit={hitIds.has(row.id)}
            class:cur={cur === row.id}
            data-id={row.id}
            role="treeitem"
            tabindex="-1"
            aria-selected={sel === row.id}
            aria-expanded={box ? row.open : undefined}
            style:--d={row.depth}
            onclick={() => (sel = row.id)}
            ondblclick={() => toggle(row)}
          >
            {#if box && row.size}
              <button class="tw" class:open={row.open} onclick={(e) => { e.stopPropagation(); sel = row.id; toggle(row) }} aria-label={row.open ? 'fold' : 'unfold'} tabindex="-1"><ChevronRight size={13} /></button>
            {:else}<span class="tw"></span>{/if}
            {#if row.key !== null}
              {@const [a, m, b] = parts(String(row.key))}
              {#if typeof row.key === 'number'}<span class="ji">{row.key}</span>{:else}<span class="jk">{a}{#if m}<mark>{m}</mark>{/if}{b}</span>{/if}<span class="jc">:</span>
            {/if}
            {#if box}
              {#if row.open}<span class="jbr">{row.kind === 'array' ? '[' : '{'}</span>{:else}<span class="jpv">{preview(row)}</span>{/if}
              <span class="jcount">{count(row)}</span>
              {#if row.fromString}<span class="jtag" title="this was a string holding JSON">decoded string</span>{/if}
            {:else}
              {@const [a, m, b] = parts(prim(row))}
              <span class="v-{row.kind}" title={row.kind === 'string' && (row.value as string).length > 240 ? (row.value as string) : undefined}>{a}{#if m}<mark>{m}</mark>{/if}{b}</span>
              {@const ms = timestampIn(row.key, row.value)}
              {#if ms !== null}
                <button class="jtime" class:future={ms > now} title={stamp(ms)} onclick={(e) => { e.stopPropagation(); send('time', String(row.value)) }}><Clock size={11} />{relative(ms, now)}</button>
              {/if}
            {/if}
            <span class="jacts">
              <button onclick={(e) => { e.stopPropagation(); copyValue(row) }} aria-label="copy value" title="copy value"><Copy size={13} /></button>
              <button onclick={(e) => { e.stopPropagation(); copyPath(row) }} aria-label="copy path" title="copy path {jqPath(row.segs)}"><Link2 size={13} /></button>
              {#if box && row.depth}<button onclick={(e) => { e.stopPropagation(); focus(row) }} aria-label="filter to this node" title="filter to this node"><Crosshair size={13} /></button>{/if}
            </span>
          </div>
        {/each}
        {#if rows.length > lim}
          <div class="jmore">{(rows.length - lim).toLocaleString()} more rows <button class="btn sm" onclick={() => (lim += 5000)}>show more</button></div>
        {/if}
      </div>
      <div class="jt-path">
        {#if selRow}
          <code>{jqPath(selRow.segs)}</code>
          <span class="dim">{selRow.kind}{selRow.size || selRow.kind === 'object' || selRow.kind === 'array' ? ' · ' + count(selRow) : ''}</span>
          <span class="grow"></span>
          <button class="btn sm ghost" onclick={() => copyPath(selRow)}>copy path</button>
          <button class="btn sm ghost" onclick={() => copyValue(selRow)}>copy value</button>
        {:else}
          <span class="dim">click a row to see its path · ↑↓ move · ←→ fold · Enter toggle · ⌘C copy value</span>
        {/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .path { flex: 1; min-width: 160px; max-width: 360px; padding: 6px 10px; }
  .good { color: var(--green); }
  .msgline.warn { color: var(--yellow); }
  .msgline .btn { margin-left: 8px; }
  .dim { color: var(--fg-dim); }
  .grow { flex: 1; }
  .seg.sm :global(button) { height: 24px; padding: 0 9px; font-size: 12px; }

  .jt-bar { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-bottom: 1px solid var(--border); flex-wrap: wrap; }
  .jt-find { display: flex; flex: 1 1 200px; max-width: 320px; align-items: center; gap: 6px; height: 28px; padding: 0 8px; background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--radius-sm); color: var(--fg-dim); min-width: 0; }
  .jt-find:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px var(--ring); }
  .jt-find input { flex: 1; min-width: 0; border: none; background: none; padding: 0; height: 26px; box-shadow: none !important; font-size: 12.5px; }
  .jt-n { font-size: 11.5px; font-variant-numeric: tabular-nums; }
  .jt-lbl { font-size: 12px; color: var(--fg-dim); }
  .icon { display: grid; place-items: center; width: 26px; height: 26px; border: none; border-radius: var(--radius-sm); background: none; color: var(--fg-dim); cursor: pointer; }
  .icon:hover:not(:disabled) { background: var(--bg-hover); color: var(--fg); }
  .icon:disabled { opacity: 0.4; cursor: default; }

  .jt { flex: 1; overflow: auto; padding: 8px 0 16px; font-family: var(--mono); font-size: 12.5px; line-height: 1; outline: none; }
  .jr { position: relative; display: flex; align-items: center; gap: 4px; height: 26px; padding: 0 10px 0 calc(8px + var(--d) * 18px); white-space: nowrap; cursor: default; }
  /* indent guides */
  .jr::before { content: ''; position: absolute; inset: 0 auto 0 0; width: calc(8px + var(--d) * 18px); background: repeating-linear-gradient(to right, transparent 0 16px, var(--border) 16px 17px, transparent 17px 18px); background-position: 8px 0; background-size: calc(var(--d) * 18px) 100%; background-repeat: no-repeat; pointer-events: none; }
  .jr:hover { background: var(--bg-hover); }
  .jr.hit { background: color-mix(in srgb, var(--yellow) 8%, transparent); }
  .jr.cur { background: color-mix(in srgb, var(--yellow) 18%, transparent); }
  .jr.sel { background: var(--accent-soft); box-shadow: inset 2px 0 0 var(--accent); }
  .jt:focus-visible .jr.sel { box-shadow: inset 2px 0 0 var(--accent), inset 0 0 0 1px var(--accent); }
  .tw { display: grid; place-items: center; width: 16px; height: 16px; flex-shrink: 0; padding: 0; border: none; border-radius: 4px; background: none; color: var(--fg-dim); cursor: pointer; }
  .tw :global(svg) { transition: transform 0.12s; }
  .tw.open :global(svg) { transform: rotate(90deg); }
  button.tw:hover { background: var(--surface-2); color: var(--fg); }
  .ji { color: var(--fg-dim); }
  .jc { color: var(--fg-dim); margin-right: 4px; }
  .jbr { color: var(--fg-dim); }
  .jpv { color: var(--fg-dim); overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .jcount { flex-shrink: 0; margin-left: 6px; padding: 2px 6px; border-radius: 999px; background: var(--surface-2); color: var(--fg-dim); font-family: var(--sans); font-size: 10.5px; font-weight: 500; }
  .jtag { flex-shrink: 0; padding: 2px 6px; border-radius: 999px; background: var(--accent-soft); color: var(--accent); font-family: var(--sans); font-size: 10.5px; font-weight: 600; }
  .jtime { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; height: 18px; margin-left: 8px; padding: 0 7px; border: none; border-radius: 999px; background: var(--surface-2); color: var(--fg-dim); font-family: var(--sans); font-size: 10.5px; font-weight: 500; cursor: pointer; }
  .jtime:hover { background: var(--accent-soft); color: var(--accent); }
  .jtime.future { background: var(--accent-soft); color: var(--accent); }
  .v-string { color: var(--green); overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .v-number { color: var(--orange); }
  .v-boolean { color: var(--cyan); }
  .v-null { color: var(--fg-dim); font-style: italic; }
  mark { background: color-mix(in srgb, var(--yellow) 45%, transparent); color: inherit; border-radius: 2px; }
  .jacts { display: none; margin-left: auto; padding-left: 12px; gap: 2px; flex-shrink: 0; }
  .jr:hover .jacts, .jr.sel .jacts { display: flex; }
  .jacts button { display: grid; place-items: center; width: 22px; height: 22px; padding: 0; border: none; border-radius: 4px; background: none; color: var(--fg-dim); cursor: pointer; }
  .jacts button:hover { background: var(--surface-2); color: var(--fg); }
  .jmore { display: flex; gap: 8px; align-items: center; justify-content: center; padding: 12px; color: var(--fg-dim); font-family: var(--sans); font-size: 12px; }
  .jt-path { display: flex; align-items: center; gap: 8px; min-height: 36px; padding: 4px 10px 4px 16px; border-top: 1px solid var(--border); font-size: 12px; overflow: hidden; white-space: nowrap; }
  .jt-path code { color: var(--accent); font-size: 12px; overflow: hidden; text-overflow: ellipsis; }
  .jt-path .dim { overflow: hidden; text-overflow: ellipsis; }
  @media (max-width: 720px) {
    .jr { height: 32px; }
    .jacts { display: none !important; }
    .jt-path .dim:only-child { display: none; }
  }
</style>
