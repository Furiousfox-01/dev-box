<script lang="ts">
  import { tick } from 'svelte'
  import { show } from '../lib/toast.svelte'
  import { send, take } from '../lib/ui.svelte'
  import { decodeJwt } from '../lib/codec'
  import { timestampIn, relative } from '../lib/time'
  import { H, prettyJson } from '../lib/html'
  import { copy } from '../lib/clipboard'
  import {
    LEVELS,
    parseLogs,
    parseQuery,
    matches,
    columnsOf,
    getPath,
    exportEntries,
    download,
    latencyOf,
    fmtMs,
    timeOf,
    groupTxns,
    ID_KEYS,
    type Txn,
    type Entry,
    type Level,
    type ExportFmt,
    type ParseResult,
  } from '../lib/logs'

  import { restored, track } from '../lib/session'

  const CAP = 500
  const TXN_CAP = 200
  const STEP_CAP = 100
  type View = 'list' | 'table' | 'txns'
  const r = restored<{ source: string; fileName: string; query: string; view: View; active: Record<Level, boolean> }>('logs')

  let source = $state(r?.source ?? '')
  let fileName = $state(r?.fileName ?? '')
  let result: ParseResult = $state({ entries: [], format: 'empty', badLines: 0 })
  let query = $state(r?.query ?? '')
  let debounced = $state(r?.query ?? '')
  let active: Record<Level, boolean> = $state(r?.active ?? { trace: true, debug: true, info: true, warn: true, error: true, fatal: true, other: true })
  let view: View = $state(r?.view ?? 'list')
  let expanded: Set<number> = $state(new Set())
  let limit = $state(CAP)
  let dragging = $state(false)
  let copiedKey = $state('')
  let raw: Set<number> = $state(new Set())
  const HOT = /status|error|err|code|content_type|level/i
  const obj = (e: Entry) => (e.data ?? {}) as Record<string, unknown>
  const idKeys = (e: Entry) => ID_KEYS.filter((k) => typeof obj(e)[k] === 'string').map((k) => [k, obj(e)[k] as string]).slice(0, 2)
  // strips show the clock; the full stamp lives in the title
  const clock = (t: string) => t.match(/\d\d:\d\d:\d\d(?:[.,]\d+)?/)?.[0] ?? t
  let loading = $state(false)

  $effect(() => {
    const t = take('logs')
    if (t !== null) {
      source = t
      fileName = ''
    }
  })

  $effect(() => track('logs', $state.snapshot({ source, fileName, query, view, active })))

  // debounce search so big files stay responsive
  $effect(() => {
    const q = query
    const h = setTimeout(() => {
      debounced = q
      limit = CAP
    }, 150)
    return () => clearTimeout(h)
  })

  // re-parse when the pasted/loaded source changes (debounced for typing)
  $effect(() => {
    const s = source
    const h = setTimeout(() => {
      result = parseLogs(s)
      expanded = new Set()
      limit = CAP
    }, 200)
    return () => clearTimeout(h)
  })

  const counts = $derived.by(() => {
    const c: Record<Level, number> = { trace: 0, debug: 0, info: 0, warn: 0, error: 0, fatal: 0, other: 0 }
    for (const e of result.entries) c[e.level]++
    return c
  })

  const filtered = $derived.by(() => {
    const terms = parseQuery(debounced)
    return result.entries.filter((e) => active[e.level] && matches(e, terms))
  })

  const visible = $derived(filtered.slice(0, limit))
  const cols = $derived(columnsOf(filtered))
  const txns = $derived(view === 'txns' ? groupTxns(filtered) : [])
  // -1 = no entry carries a latency, so the column is hidden
  const maxLat = $derived(filtered.reduce((m, e) => Math.max(m, latencyOf(e) ?? -1), -1))
  const latW = (ms: number) => (maxLat > 0 ? Math.max(4, (Math.log1p(ms) / Math.log1p(maxLat)) * 100) : 4)
  const latC = (ms: number) => (ms >= 2000 ? 'var(--red)' : ms >= 1000 ? 'var(--yellow)' : 'var(--accent)')

  /** dot position on a transaction's track: by time when stamped, else by order */
  function pos(t: Txn, e: Entry, i: number): number {
    const at = timeOf(e)
    if (t.start !== null && t.span > 0 && at !== null) return ((at - t.start) / t.span) * 100
    return t.entries.length > 1 ? (i / (t.entries.length - 1)) * 100 : 0
  }
  function offset(t: Txn, e: Entry): string {
    const at = timeOf(e)
    return t.start !== null && at !== null ? '+' + fmtMs(at - t.start) : ''
  }

  async function jump(t: Txn, e: Entry | null) {
    query = debounced = t.key + ':' + t.id
    view = 'list'
    expanded = new Set(e ? [e.idx] : [])
    if (!e) return
    await tick()
    document.getElementById('lv-e' + e.idx)?.scrollIntoView({ block: 'center' })
  }

  /** a one-line decode under a field value: JWT claims or a readable time */
  function hint(k: string, v: unknown): { text: string; tool: 'jwt' | 'time'; arg: string } | null {
    if (typeof v === 'string' && /^eyJ[\w-]*\.[\w-]+\.[\w-]*$/.test(v)) {
      try {
        const j = decodeJwt(v)
        const p = (j.payload ?? {}) as Record<string, unknown>
        const bits = ['JWT', (j.header as Record<string, unknown>)?.alg as string]
        if (p.sub !== undefined) bits.push('sub ' + p.sub)
        const exp = j.claims.find((c) => c.name === 'exp')
        if (exp) bits.push('exp ' + relative(exp.at * 1000))
        return { text: bits.filter(Boolean).join(' · '), tool: 'jwt', arg: v }
      } catch {
        return null
      }
    }
    const ms = timestampIn(k, v)
    if (ms === null) return null
    return { text: new Date(ms).toLocaleString(undefined, { timeZoneName: 'short' }) + ' · ' + relative(ms), tool: 'time', arg: String(v) }
  }

  function cell(e: Entry, c: string): string {
    if (!e.data) return ''
    const v = getPath(e.data, c)
    if (v === undefined || v === null) return ''
    return typeof v === 'object' ? JSON.stringify(v) : String(v)
  }

  function toggle(i: number) {
    const n = new Set(expanded)
    if (n.has(i)) n.delete(i)
    else n.add(i)
    expanded = n
  }

  function expandAll(open: boolean) {
    expanded = open ? new Set(visible.map((e) => e.idx)) : new Set()
  }

  async function loadFile(f: File) {
    loading = true
    try {
      source = await f.text()
      fileName = f.name
    } finally {
      loading = false
    }
  }

  function onPick(ev: Event) {
    const f = (ev.target as HTMLInputElement).files?.[0]
    if (f) loadFile(f)
    ;(ev.target as HTMLInputElement).value = ''
  }

  function onDrop(ev: DragEvent) {
    ev.preventDefault()
    dragging = false
    const f = ev.dataTransfer?.files?.[0]
    if (f) loadFile(f)
  }

  function doExport(fmt: ExportFmt) {
    const out = exportEntries(filtered, fmt)
    const base = (fileName || 'logs').replace(/\.[^.]+$/, '')
    download(out.text, out.mime, base + '-filtered.' + out.ext)
  }

  async function copyEntry(e: Entry, key: string) {
    const ok = await copy(e.data ? JSON.stringify(e.data, null, 2) : e.raw)
    if (ok) {
      copiedKey = key
      setTimeout(() => (copiedKey = ''), 1200)
    }
  }

  function clear() {
    const [ps, pf, pq] = [source, fileName, query]
    source = ''
    fileName = ''
    query = ''
    if (ps) show('logs cleared', () => ((source = ps), (fileName = pf), (query = pq)))
  }

  function sample() {
    // synthetic Euler-shaped trace: one order that fails on RuPay and recovers on HDFC
    const base = Date.UTC(2026, 10, 20, 6, 9, 58, 102)
    const t = { txn_id: 'txn_01JD7Q4M2V9K', order_id: 'ord_8F2K19QX', merchant_id: 'm_acme_retail' }
    const rows: [number, Record<string, unknown>][] = [
      [0, { level: 'info', action: 'TXN_INITIATED', message: 'order created', ...t, amount: 1499 }],
      [29, { level: 'info', action: 'ROUTED', message: 'priority logic picked RUPAY', ...t, gateway: 'RUPAY', priority: 1 }],
      [38, { level: 'debug', action: 'NTS_REQUEST_SENT', message: 'card auth request', ...t, gateway: 'RUPAY' }],
      [2410, { level: 'warn', action: 'UPSTREAM_SLOW', message: 'no response after 2 000 ms', ...t, gateway: 'RUPAY', latency_ms: 2371 }],
      [4316, { level: 'error', action: 'RUPAY_RESPONSE_DECODE_FAILED', message: 'NTS returned 503 text/html', ...t, gateway: 'RUPAY', http_status: 503, content_type: 'text/html', latency_ms: 28041 }],
      [4328, { level: 'warn', action: 'RETRY', message: 'retry 1/2', ...t, gateway: 'RUPAY' }],
      [6509, { level: 'error', action: 'RETRY_TIMEOUT', message: 'gateway timeout', ...t, gateway: 'RUPAY', http_status: 504, latency_ms: 2180 }],
      [6518, { level: 'info', action: 'FAILOVER', message: 'switching to HDFC', ...t, gateway: 'HDFC', priority: 2 }],
      [6800, { level: 'info', action: 'AUTH_SUCCESS', message: 'authorised', ...t, gateway: 'HDFC', http_status: 200, latency_ms: 281 }],
      [6942, { level: 'info', action: 'CHARGED', message: '₹1 499.00 captured', ...t, gateway: 'HDFC', http_status: 200, latency_ms: 142 }],
    ]
    source = rows.map(([ms, r]) => JSON.stringify({ time: new Date(base + ms).toISOString(), ...r })).join('\n')
    fileName = 'sample-euler.jsonl'
  }

  const formatLabel = $derived(
    result.format === 'empty'
      ? ''
      : { ndjson: 'NDJSON', json: 'JSON', concatenated: 'JSON stream', text: 'plain text', empty: '' }[result.format],
  )
</script>

{#snippet msg(e: Entry)}{#if e.data && e.msg.indexOf(' · ') > 0}<b class="lv-act">{e.msg.slice(0, e.msg.indexOf(' · '))}</b> · {e.msg.slice(e.msg.indexOf(' · ') + 3)}{:else}{e.msg || (e.data ? '' : e.raw)}{/if}{/snippet}
{#snippet lat(ms: number | null)}
  <span class="lv-lat">{#if ms !== null}<span>{fmtMs(ms)}</span><i style="--w:{latW(ms) / 100};background:{latC(ms)}"></i>{/if}</span>
{/snippet}

<div class="toolbar">
  <label class="btn primary" for="log-file">open file…</label>
  <input id="log-file" type="file" onchange={onPick} style="display:none" />
  <button class="btn" onclick={sample}>sample</button>
  <button class="btn" onclick={clear}>clear</button>
  <div class="seg">
    <button class:active={view === 'list'} onclick={() => (view = 'list')}>list</button>
    <button class:active={view === 'table'} onclick={() => (view = 'table')}>table</button>
    <button class:active={view === 'txns'} onclick={() => (view = 'txns')}>txns</button>
  </div>
  {#if view === 'list'}
    <button class="btn" onclick={() => expandAll(true)}>expand all</button>
    <button class="btn" onclick={() => expandAll(false)}>collapse</button>
  {/if}
  <span class="stat" style="margin-left:auto;">
    {#if result.entries.length}
      {formatLabel} · <b>{filtered.length.toLocaleString()}</b> / {result.entries.length.toLocaleString()} entries
      {#if result.badLines}· <span class="warn">{result.badLines} non-JSON</span>{/if}
    {:else if loading}loading…{/if}
  </span>
</div>

<div class="toolbar lv-filters">
  <input class="lv-search" type="text" bind:value={query} spellcheck="false" placeholder='search…  field:value  -exclude' title='text · field:value · a.b.c:value · "phrase" · -exclude' />
  <div class="lv-levels">
    {#each LEVELS as l}
      <button class="lv-chip lv-{l}" class:off={!active[l]} onclick={() => (active[l] = !active[l])} disabled={!counts[l]}>
        {l} <b>{counts[l]}</b>
      </button>
    {/each}
  </div>
  <select aria-label="export" disabled={!filtered.length} value="" onchange={(ev) => { const f = ev.currentTarget.value; ev.currentTarget.value = ''; if (f) doExport(f as ExportFmt) }}>
    <option value="">export</option>
    {#each ['jsonl', 'json', 'csv', 'txt'] as f}<option value={f}>{f}</option>{/each}
  </select>
</div>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="lv-body"
  class:drag={dragging}
  ondragover={(e) => {
    e.preventDefault()
    dragging = true
  }}
  ondragleave={() => (dragging = false)}
  ondrop={onDrop}
>
  {#if !result.entries.length}
    <div class="lv-empty">
      <p>Drop a log file here, open one, or paste logs below.</p>
      <p class="dim">NDJSON, a JSON array, pretty-printed objects, or plain text lines.</p>
      <textarea class="lv-paste" bind:value={source} spellcheck="false" placeholder="paste logs…"></textarea>
    </div>
  {:else if !filtered.length}
    <div class="lv-empty"><p>No entries match the current filters.</p></div>
  {:else if view === 'list'}
    <div class="lv-list">
      <div class="lv-head" aria-hidden="true"><span class="lv-n">#</span><span class="lv-lvl">level</span><span class="lv-time">time</span><span class="lv-msg">message</span>{#if maxLat >= 0}<span class="lv-lat">latency</span>{/if}</div>
      {#each visible as e (e.idx)}
        <div class="lv-row lv-{e.level}" id="lv-e{e.idx}" class:open={expanded.has(e.idx)}>
          <button class="lv-line" aria-expanded={expanded.has(e.idx)} onclick={() => toggle(e.idx)}>
            <span class="lv-n">{e.idx + 1}</span>
            <span class="lv-lvl" data-l={e.level}><span class="sr">{e.level}</span></span>
            <span class="lv-time" title={e.time}>{clock(e.time)}</span>
            <span class="lv-msg">{@render msg(e)}</span>
            {#if maxLat >= 0}{@render lat(latencyOf(e))}{/if}
          </button>
          {#if expanded.has(e.idx)}
            <div class="lv-detail">
              {#if e.data && !raw.has(e.idx)}
                <dl class="lv-kv">
                  {#each Object.entries(obj(e)) as [k, v]}
                    <div class:hot={HOT.test(k) && /^[45]|fail|error|text\/html/i.test(String(v))}><dt>{k}</dt><dd>{typeof v === 'object' && v ? JSON.stringify(v) : String(v)}</dd>{#if hint(k, v)}{@const h = hint(k, v)!}<p class="lv-hint">{h.text} <button onclick={() => send(h.tool, h.arg)}>open in {h.tool === 'jwt' ? 'JWT' : 'Time'}</button></p>{/if}</div>
                  {/each}
                </dl>
              {:else}
                <pre>{#if e.data}{@html prettyJson(e.data)}{:else}{e.raw}{/if}</pre>
              {/if}
              <div class="lv-acts">
                <button class="btn sm" class:copied={copiedKey === 'e' + e.idx} onclick={() => copyEntry(e, 'e' + e.idx)}>{copiedKey === 'e' + e.idx ? 'copied' : 'copy'}</button>
                {#if e.data}<button class="btn sm" onclick={() => { const n = new Set(raw); n.has(e.idx) ? n.delete(e.idx) : n.add(e.idx); raw = n }}>{raw.has(e.idx) ? 'fields' : 'raw JSON'}</button>{/if}
                {#each idKeys(e) as [k, v]}<button class="btn sm primary" onclick={() => (query = k + ':' + v)}>filter by {k}</button>{/each}
              </div>
            </div>
          {/if}
        </div>
      {/each}
      {#if filtered.length > visible.length}
        <div class="lv-more">
          Showing {visible.length.toLocaleString()} of {filtered.length.toLocaleString()}.
          <button class="btn" onclick={() => (limit += CAP)}>show {CAP} more</button>
          <button class="btn" onclick={() => (limit = filtered.length)}>show all</button>
        </div>
      {/if}
    </div>
  {:else if view === 'txns'}
    {#if !txns.length}
      <div class="lv-empty">
        <p>No transaction ids in these entries.</p>
        <p class="dim">Entries are grouped by {ID_KEYS.join(', ')}.</p>
      </div>
    {:else}
      <div class="lv-txns">
        {#each txns.slice(0, TXN_CAP) as t (t.key + t.id)}
          <section class="lv-txn">
            <header>
              <span class="lv-tid">{t.id}</span>
              <span class="dim">{t.key}</span>
              <span class="lv-pill {t.outcome}">{t.outcome}</span>
              <span class="lv-tmeta">{t.entries.length} events · {fmtMs(t.span)}{#if t.path.length}{' · '}<b>{t.path.join(' → ')}</b>{/if}</span>
            </header>
            <div class="lv-track" aria-hidden="true">
              {#each t.entries as e, i}<i class="lv-{e.level}" style="left:{pos(t, e, i)}%" title="{offset(t, e)} {e.msg}"></i>{/each}
            </div>
            <ol class="lv-steps">
              {#each t.entries.slice(0, STEP_CAP) as e, i}
                <li>
                  <button class="lv-step lv-{e.level}" class:fail={i === t.firstFail} onclick={() => jump(t, e)}>
                    <span class="lv-off">{offset(t, e)}</span>
                    <span class="lv-dot"><span class="sr">{e.level}</span></span>
                    <span class="lv-msg">{@render msg(e)}</span>
                    {#if i === t.firstFail}<span class="lv-ff">first failure</span>{/if}
                    {@render lat(latencyOf(e))}
                  </button>
                </li>
              {/each}
            </ol>
            {#if t.entries.length > STEP_CAP}<button class="btn sm lv-allsteps" onclick={() => jump(t, null)}>all {t.entries.length} events in list</button>{/if}
          </section>
        {/each}
        {#if txns.length > TXN_CAP}<div class="lv-more">Showing the first {TXN_CAP} of {txns.length.toLocaleString()} transactions. Filter to narrow down.</div>{/if}
      </div>
    {/if}
  {:else}
    <div class="lv-tablewrap">
      <table class="lv-table">
        <thead>
          <tr>
            <th>#</th>
            {#each cols as c}<th>{c}</th>{/each}
            {#if filtered.some((e) => !e.data)}<th>_raw</th>{/if}
          </tr>
        </thead>
        <tbody>
          {#each visible as e (e.idx)}
            <tr class="lv-{e.level}">
              <td class="n">{e.idx + 1}</td>
              {#each cols as c}<td title={cell(e, c)}>{cell(e, c)}</td>{/each}
              {#if filtered.some((x) => !x.data)}<td title={e.data ? '' : e.raw}>{e.data ? '' : e.raw}</td>{/if}
            </tr>
          {/each}
        </tbody>
      </table>
      {#if filtered.length > visible.length}
        <div class="lv-more">
          Showing {visible.length.toLocaleString()} of {filtered.length.toLocaleString()}.
          <button class="btn" onclick={() => (limit += CAP)}>show {CAP} more</button>
          <button class="btn" onclick={() => (limit = filtered.length)}>show all</button>
        </div>
      {/if}
    </div>
  {/if}
  {#if dragging}<div class="lv-drop">drop to load</div>{/if}
</div>

<style>
  .warn { color: var(--yellow); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .dim { color: var(--fg-dim); }

  .lv-filters { gap: 8px; }
  .lv-search { flex: 1; min-width: 220px; }
  .lv-levels { display: flex; gap: 4px; flex-wrap: wrap; }
  /* level filters: pills with a status dot; off = hollow, empty = faint */
  .lv-chip { --c: var(--fg-dim); display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; background: color-mix(in srgb, var(--c) 12%, transparent); border: 1px solid color-mix(in srgb, var(--c) 30%, transparent); border-radius: 999px; color: var(--fg); font-family: var(--sans); font-size: 12px; font-weight: 500; text-transform: capitalize; cursor: pointer; transition: background 0.12s, opacity 0.12s; }
  .lv-chip::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--c); }
  .lv-chip b { color: var(--fg-dim); font-weight: 500; font-variant-numeric: tabular-nums; }
  .lv-chip.off { background: transparent; border-color: var(--border); color: var(--fg-dim); }
  .lv-chip.off::before { background: transparent; box-shadow: inset 0 0 0 1.5px var(--c); }
  .lv-chip:disabled { opacity: 0.4; cursor: default; }
  .lv-chip.lv-error, .lv-chip.lv-fatal { --c: var(--red); }
  .lv-chip.lv-warn { --c: var(--yellow); }
  .lv-chip.lv-info { --c: var(--info); }
  .lv-chip.lv-debug { --c: var(--accent2); }

  .lv-body { flex: 1; min-height: 0; overflow: auto; position: relative; }
  .lv-body.drag { outline: 2px dashed var(--accent); outline-offset: -4px; }
  .lv-drop { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--bg) 85%, transparent); color: var(--accent); font-size: 16px; pointer-events: none; }
  .lv-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-height: 100%; padding: 24px; text-align: center; color: var(--fg-bright); }
  .lv-empty p { margin: 4px 0; }
  .lv-paste { width: min(720px, 100%); height: 160px; margin-top: 14px; padding: 10px 12px; resize: vertical; line-height: 1.5; }

  /* entries: a dense list with a level badge; errors tinted; the open one becomes a card */
  .lv-list { padding: 12px 16px 24px; }
  .lv-head { display: flex; height: 30px; font-size: 11.5px; font-weight: 600; color: var(--fg-dim); }
  .lv-head > span { display: flex; align-items: center; padding: 0 10px; flex-shrink: 0; }
  .lv-row { --c: var(--fg-dim); border-bottom: 1px solid var(--border); }
  .lv-row:first-of-type { border-top: 1px solid var(--border); }
  .lv-row.lv-error, .lv-row.lv-fatal { --c: var(--red); background: color-mix(in srgb, var(--red) 6%, transparent); }
  .lv-row.lv-warn { --c: var(--yellow); }
  .lv-row.lv-info { --c: var(--info); }
  .lv-row.lv-debug { --c: var(--accent2); }
  .lv-row.open { margin: 10px 0; border: 1px solid var(--border-strong); border-radius: var(--radius); background: var(--bg-panel); box-shadow: var(--shadow); overflow: hidden; }
  .lv-line { display: flex; align-items: center; width: 100%; height: 34px; padding: 0; background: none; border: none; color: var(--fg); font: inherit; font-family: var(--mono); font-size: 12.5px; text-align: left; cursor: pointer; border-radius: 0; }
  .lv-line > span { padding: 0 10px; flex-shrink: 0; }
  .lv-line:hover { background: var(--bg-hover); }
  .lv-n { color: var(--fg-dim); min-width: 48px; text-align: right; }
  .lv-head .lv-n { justify-content: flex-end; }
  .lv-lvl { width: 76px; }
  .lv-line .lv-lvl::before { content: attr(data-l); display: inline-block; min-width: 50px; text-align: center; padding: 1px 6px; border-radius: 5px; font-family: var(--sans); font-size: 10.5px; font-weight: 700; letter-spacing: 0.3px; text-transform: uppercase; color: var(--c); background: color-mix(in srgb, var(--c) 14%, transparent); }
  .lv-time { color: var(--fg-dim); min-width: 118px; }
  .lv-act { font-weight: 650; color: var(--fg); }
  .lv-msg { flex: 1 !important; flex-shrink: 1 !important; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--fg-bright); }
  .lv-detail { position: relative; padding: 14px 16px 14px; border-top: 1px solid var(--border); }
  .lv-kv { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px 20px; margin: 0 0 14px; }
  .lv-kv div { min-width: 0; }
  .lv-kv dt { font-family: var(--sans); font-size: 11.5px; font-weight: 500; color: var(--fg-dim); }
  .lv-kv dd { margin: 3px 0 0; font-family: var(--mono); font-size: 12.5px; overflow-wrap: anywhere; color: var(--fg); }
  .lv-kv .hot dd { color: var(--red); }
  .lv-acts { display: flex; gap: 6px; }
  .lv-detail pre { margin: 0 0 12px; white-space: pre-wrap; word-break: break-word; font-size: 12px; line-height: 1.55; font-family: var(--mono); }
  .lv-more { padding: 12px; text-align: center; color: var(--fg-dim); display: flex; gap: 8px; justify-content: center; align-items: center; }

  /* latency: log-scaled bar + text; the column only exists when some entry has one */
  .lv-lat { display: flex; align-items: center; gap: 8px; width: 132px; flex-shrink: 0; color: var(--fg-dim); font-variant-numeric: tabular-nums; }
  .lv-lat > span { min-width: 52px; text-align: right; padding: 0 !important; }
  .lv-lat i { display: block; flex: 0 0 auto; width: calc(56px * var(--w, 1)); height: 4px; border-radius: 2px; opacity: 0.85; }
  .lv-line .lv-lat, .lv-head .lv-lat { padding: 0 10px; }
  .lv-hint { margin: 3px 0 0; font-family: var(--sans); font-size: 11.5px; color: var(--fg-dim); overflow-wrap: anywhere; }
  .lv-hint button { margin-left: 4px; padding: 0; background: none; border: none; color: var(--accent); font: inherit; cursor: pointer; }
  .lv-hint button:hover { text-decoration: underline; }

  /* transactions: one card per id; a time track, then the steps */
  .lv-txns { padding: 12px 16px 24px; display: flex; flex-direction: column; gap: 12px; }
  .lv-txn { border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-panel); padding: 12px 14px 8px; }
  .lv-txn header { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; font-size: 12px; }
  .lv-tid { font-family: var(--mono); font-size: 13px; font-weight: 600; color: var(--fg); }
  .lv-tmeta { margin-left: auto; color: var(--fg-dim); font-variant-numeric: tabular-nums; }
  .lv-tmeta b { color: var(--fg-bright); font-weight: 600; font-family: var(--mono); font-size: 11.5px; }
  .lv-pill { --c: var(--green); padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; color: var(--c); background: color-mix(in srgb, var(--c) 14%, transparent); }
  .lv-pill.recovered { --c: var(--yellow); }
  .lv-pill.failed { --c: var(--red); }
  .lv-track { position: relative; height: 14px; margin: 12px 6px 6px; }
  .lv-track::before { content: ''; position: absolute; left: 0; right: 0; top: 6px; height: 2px; border-radius: 1px; background: var(--border-strong); }
  .lv-track i { --c: var(--fg-dim); position: absolute; top: 3px; width: 8px; height: 8px; margin-left: -4px; border-radius: 50%; background: var(--c); box-shadow: 0 0 0 2px var(--bg-panel); }
  .lv-steps { list-style: none; margin: 0; padding: 0; }
  .lv-step { --c: var(--fg-dim); display: flex; align-items: center; gap: 10px; width: 100%; height: 30px; padding: 0 8px 0 6px; background: none; border: none; border-left: 2px solid transparent; border-radius: 0; color: var(--fg-bright); font-family: var(--mono); font-size: 12px; text-align: left; cursor: pointer; }
  .lv-step:hover { background: var(--bg-hover); }
  .lv-step.fail { border-left-color: var(--red); background: color-mix(in srgb, var(--red) 7%, transparent); }
  .lv-off { width: 64px; flex-shrink: 0; text-align: right; color: var(--fg-dim); font-variant-numeric: tabular-nums; }
  .lv-dot { width: 8px; height: 8px; flex-shrink: 0; border-radius: 50%; background: var(--c); }
  .lv-step .lv-msg { flex: 1; }
  .lv-ff { flex-shrink: 0; padding: 0 6px; border-radius: 4px; font-family: var(--sans); font-size: 10.5px; font-weight: 600; color: var(--red); background: color-mix(in srgb, var(--red) 14%, transparent); }
  .lv-step .lv-lat { width: 120px; }
  .lv-allsteps { margin: 6px 0 4px 6px; }
  .lv-track i.lv-error, .lv-track i.lv-fatal, .lv-step.lv-error, .lv-step.lv-fatal { --c: var(--red); }
  .lv-track i.lv-warn, .lv-step.lv-warn { --c: var(--yellow); }
  .lv-track i.lv-info, .lv-step.lv-info { --c: var(--info); }
  .lv-track i.lv-debug, .lv-step.lv-debug { --c: var(--accent2); }

  .lv-tablewrap { overflow: auto; height: 100%; }
  .lv-table { border-collapse: collapse; font-size: 12px; min-width: 100%; }
  .lv-table th { position: sticky; top: 0; background: var(--bg-alt); color: var(--fg-dim); text-align: left; padding: 5px 10px; border-bottom: 1px solid var(--border); border-right: 1px solid var(--border); font-weight: 600; white-space: nowrap; }
  .lv-table td { padding: 3px 10px; border-bottom: 1px solid var(--border); border-right: 1px solid var(--border); max-width: 360px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lv-table td.n { color: var(--fg-dim); text-align: right; }
  .lv-table tr.lv-error td, .lv-table tr.lv-fatal td { background: color-mix(in srgb, var(--red) 7%, transparent); }
  .lv-table tr.lv-warn td { background: color-mix(in srgb, var(--yellow) 7%, transparent); }
  .lv-table tr:hover td { background: var(--bg-hover); }
  @media (max-width: 720px) {
    .lv-list { padding: 8px; }
    .lv-n { display: none !important; }
    .lv-lvl { width: 66px; padding: 0 6px !important; }
    .lv-time, .lv-head .lv-time { min-width: 0; padding: 0 8px !important; }
    .lv-detail { padding: 10px 12px 12px; }
    .lv-lat { width: auto; min-width: 52px; justify-content: flex-end; }
    .lv-lat i { display: none; }
    .lv-line .lv-lat, .lv-head .lv-lat { padding: 0 8px; }
    .lv-txns { padding: 8px; }
    .lv-txn { padding: 10px 10px 6px; }
    .lv-tmeta { margin-left: 0; width: 100%; }
    .lv-off { width: 52px; }
    .lv-step { gap: 8px; padding: 0 4px; }
    .lv-step .lv-lat { width: auto; }
  }
</style>
