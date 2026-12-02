<script lang="ts">
  import { cleared, show } from '../lib/toast.svelte'
  import { copy } from '../lib/clipboard'
  import { download } from '../lib/logs'
  import { parse, format, jsonRoots, type Delim, type OutFmt } from '../lib/columns'
  import { runJq } from '../lib/jq'
  import { restored, track } from '../lib/session'

  const CAP = 1000
  const NAMES = { ',': 'comma', '\t': 'tab', ';': 'semicolon', '|': 'pipe', space: 'spaces', json: 'json' }
  const r = restored<{ text: string; delim: Delim; header: boolean; query: string }>('columns')
  let text = $state(r?.text ?? '')
  let delim: Delim = $state(r?.delim ?? 'auto')
  let header = $state(r?.header ?? true)
  let query = $state(r?.query ?? '')
  let jqOut = $state('')
  let jqErr = $state('')
  let jqBusy = $state(false)
  let hidden: Set<number> = $state(new Set())
  let sortCol = $state(-1)
  let sortDir = $state(1)
  let limit = $state(CAP)
  let copyLabel = $state('copy')
  let filters: Record<number, string> = $state({})
  let picked: { r: number; c: number } | null = $state(null)
  let showInput = $state(true)
  let widths: Record<number, number> = $state({})
  // drag the header's right rule to resize that column
  function grip(e: PointerEvent, i: number) {
    const th = (e.currentTarget as HTMLElement).parentElement!
    const x0 = e.clientX, w0 = th.getBoundingClientRect().width
    const move = (m: PointerEvent) => (widths[i] = Math.max(64, w0 + m.clientX - x0))
    const up = () => (removeEventListener('pointermove', move), removeEventListener('pointerup', up), (dragCol = -1))
    dragCol = i
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
  }
  let dragCol = $state(-1)
  $effect(() => track('columns', { text, delim, header, query }))

  const jsonInput = $derived(/^[[{]/.test(text.trim()))
  // a bare dotted path (_source, hits.hits._source) is resolved locally — no need to pull in the jq engine
  const q = $derived(query.trim().replace(/^\.+/, ''))
  const isPath = $derived(/^[\w$-]*(\.[\w$-]+)*$/.test(q))
  const jqActive = $derived(!!q && !isPath)

  $effect(() => {
    const filter = query.trim()
    const roots = jqActive ? jsonRoots(text) : null
    if (!roots) {
      jqOut = jqErr = ''
      jqBusy = false
      return
    }
    let live = true
    jqBusy = true
    // debounced: a filter is typed character by character, and the paste can be large
    const timer = setTimeout(() => {
      runJq(roots, filter)
        .then((o) => live && ((jqOut = o), (jqErr = '')))
        .catch((e) => live && ((jqErr = e?.message ?? String(e)), (jqOut = '')))
        .finally(() => live && (jqBusy = false))
    }, 250)
    return () => {
      live = false
      clearTimeout(timer)
    }
  })

  const parsed = $derived(parse(jqActive ? jqOut : text, delim, isPath ? q : ''))
  const width = $derived(Math.max(0, ...parsed.rows.map((x) => x.length)))
  // json keys are always the header row
  const hasHead = $derived(header || parsed.delim === 'json')
  const head = $derived(Array.from({ length: width }, (_, i) => (hasHead && parsed.rows[0]?.[i]) || 'col ' + (i + 1)))
  const body = $derived(hasHead ? parsed.rows.slice(1) : parsed.rows)
  const shownCols = $derived(head.map((_, i) => i).filter((i) => !hidden.has(i)))
  // only while auto-detecting: an explicit delimiter means they really do want it split
  const badJson = $derived(delim === 'auto' && jsonInput && !jqActive && parsed.delim !== 'json')

  const numeric = $derived(head.map((_, i) => body.length > 0 && body.every((x) => !x[i] || !isNaN(+x[i]))))
  const distinct = $derived(head.map((_, i) => new Set(body.map((x) => x[i] ?? '')).size))
  // per-column filters: case-insensitive substring, all must match
  const kept = $derived.by(() => {
    const f = Object.entries(filters).filter(([, v]) => v.trim()).map(([i, v]) => [+i, v.trim().toLowerCase()] as const)
    return f.length ? body.filter((row) => f.every(([i, v]) => (row[i] ?? '').toLowerCase().includes(v))) : body
  })
  const sorted = $derived.by(() => {
    const body = kept
    if (sortCol < 0) return body
    const num = numeric[sortCol]
    return [...body].sort((a, b) => {
      const x = a[sortCol] ?? '',
        y = b[sortCol] ?? ''
      return (num ? +x - +y : x.localeCompare(y)) * sortDir
    })
  })

  function sortBy(i: number) {
    picked = null
    if (sortCol !== i) (sortCol = i), (sortDir = 1)
    else if (sortDir === 1) sortDir = -1
    else sortCol = -1
  }
  function toggleCol(i: number) {
    const n = new Set(hidden)
    n.has(i) ? n.delete(i) : n.add(i)
    hidden = n
  }
  // exports honour hidden columns and sort order
  const outHead = $derived(shownCols.map((i) => head[i]))
  const outBody = $derived(sorted.map((row) => shownCols.map((i) => row[i] ?? '')))

  function doExport(f: OutFmt) {
    const o = format(outHead, outBody, f)
    download(o.text, o.mime, 'columns.' + o.ext)
  }
  async function doCopy() {
    copyLabel = (await copy(format(outHead, outBody, 'tsv').text)) ? 'copied ✓' : 'failed'
    setTimeout(() => (copyLabel = 'copy'), 1200)
  }
  function sample() {
    text = 'order_id,gateway,status,amount,latency_ms,note\nord_8F2K19QX,RUPAY,FAILED,1499.00,28041,"NTS returned 503 text/html"\nord_8F2K19QX,HDFC,CHARGED,1499.00,281,"failover, priority 2"\nord_3Lm9XQ2A,PAYU,CHARGED,349.50,142,\nord_7Tt0PZ11,RUPAY,PENDING,12000.00,2371,"slow ""auth"" response"'
  }
  async function copyCell(v: string) {
    if (await copy(v)) show('cell copied')
  }
  // new input → forget view state that may no longer fit
  $effect(() => {
    void text, void query
    hidden = new Set()
    filters = {}
    widths = {}
    picked = null
    sortCol = -1
    limit = CAP
  })
</script>

<div class="toolbar">
  <label class="fld" style="flex-direction:row;align-items:center;gap:6px;">
    delimiter
    <select bind:value={delim} style="width:auto;">
      <option value="auto">auto{text.trim() ? ' (' + NAMES[parsed.delim] + ')' : ''}</option>
      <option value=",">comma</option>
      <option value={'\t'}>tab</option>
      <option value=";">semicolon</option>
      <option value="|">pipe</option>
      <option value="space">spaces</option>
      <option value="json">json array / ndjson</option>
    </select>
  </label>
  <label class="chk"><input type="checkbox" bind:checked={header} disabled={parsed.delim === 'json'} /> first row is header</label>
  {#if jsonInput}
    <label class="fld" style="flex-direction:row;align-items:center;gap:6px;">
      jq
      <input bind:value={query} spellcheck="false" placeholder=".hits.hits[]._source" style="width:260px;font-family:var(--mono);" title="jq filter (real jq 1.8.2, loaded on first use). A bare dotted path like _source or hits.hits._source is resolved without it." />
    </label>
  {/if}
  <button class="btn" onclick={sample}>sample</button>
  <button class="btn" onclick={() => (text = cleared(text, (v) => (text = v)))}>clear</button>
  <div style="flex:1"></div>
  <span class="stat">{#if body.length}<b>{body.length.toLocaleString()}</b> rows · <b>{width}</b> cols{/if}</span>
  <span class="stat">export:</span>
  {#each ['csv', 'tsv', 'json', 'md'] as f}
    <button class="btn" disabled={!body.length} onclick={() => doExport(f as OutFmt)}>{f}</button>
  {/each}
  <button class="btn primary" disabled={!body.length} onclick={doCopy}>{copyLabel}</button>
</div>

{#if width > 1}
  <div class="toolbar chips">
    <span class="stat">columns:</span>
    {#each head as h, i}
      <button class="chip" class:off={hidden.has(i)} onclick={() => toggleCol(i)}>{h}</button>
    {/each}
  </div>
{/if}

<div class="split">
  {#if showInput}
    <div class="pane in" style="flex: 0 0 30%;">
      <div class="pane-label">input</div>
      <textarea bind:value={text} spellcheck="false" wrap="off" placeholder="paste CSV · TSV · pipe/semicolon separated · aligned columns (ps, docker ps…) · JSON array · NDJSON"></textarea>
    </div>
  {/if}
  <div class="pane">
    <div class="pane-label">
      <button class="btn sm" onclick={() => (showInput = !showInput)} title="more room for the table">{showInput ? 'hide input' : 'show input'}</button>
      table
      <span class="grow"></span>
      {#if body.length}<span class="stat" title="click a header to sort · drag its right edge to resize · click a cell to inspect">{kept.length === body.length ? '' : kept.length.toLocaleString() + ' of '}{body.length.toLocaleString()} rows</span>{/if}
    </div>
    <div class="wrap">
      {#if jqErr}
        <p class="dim err">jq: {jqErr}</p>
      {:else if jqBusy}
        <p class="dim">running jq…</p>
      {:else if badJson}
        <p class="dim">Looks like JSON but doesn't parse — truncated paste, or trailing output after the last value?</p>
      {:else if !body.length}
        <p class="dim">Paste a table on the left, or try <button class="btn sm" onclick={sample}>sample</button></p>
      {:else}
        <table>
          <thead>
            <tr>
              <th class="n">#</th>
              {#each shownCols as i (i)}
                <th class:num={numeric[i]} style:width={widths[i] ? widths[i] + 'px' : null} style:max-width={widths[i] ? widths[i] + 'px' : null} aria-sort={sortCol === i ? (sortDir === 1 ? 'ascending' : 'descending') : 'none'}>
                  <button class="sort" onclick={() => sortBy(i)} title="{distinct[i]} distinct">{head[i]}<span class="dir">{sortCol === i ? (sortDir === 1 ? '▲' : '▼') : ''}</span></button>
                  <span class="grip" class:on={dragCol === i} onpointerdown={(e) => grip(e, i)} role="separator" aria-orientation="vertical" aria-label="resize {head[i]}"></span>
                </th>
              {/each}
            </tr>
            <tr class="frow">
              <th class="n"></th>
              {#each shownCols as i (i)}
                <th><input type="text" class="flt" placeholder="filter" aria-label="filter {head[i]}" bind:value={filters[i]} /></th>
              {/each}
            </tr>
          </thead>
          <tbody>
            {#each sorted.slice(0, limit) as row, n}
              <tr class:sel={picked?.r === n}>
                <td class="n">{n + 1}</td>
                {#each shownCols as i (i)}
                  <td style:max-width={widths[i] ? widths[i] + 'px' : null} class:num={numeric[i]} class:on={picked?.r === n && picked?.c === i} title={row[i] ?? ''} onclick={() => (picked = { r: n, c: i })}>{row[i] ?? ''}</td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
        {#if !kept.length}<p class="dim">No rows match the column filters.</p>{/if}
        {#if sorted.length > limit}
          <div class="more">
            Showing {limit.toLocaleString()} of {sorted.length.toLocaleString()}.
            <button class="btn" onclick={() => (limit += CAP)}>show {CAP} more</button>
            <button class="btn" onclick={() => (limit = sorted.length)}>show all</button>
          </div>
        {/if}
      {/if}
    </div>
    {#if picked && sorted[picked.r]}
      {@const v = sorted[picked.r][picked.c] ?? ''}
      <div class="cell">
        <span class="k">{head[picked.c]}</span>
        <span class="v">{v || '(empty)'}</span>
        <button class="btn sm" onclick={() => copyCell(v)}>copy cell</button>
        <button class="btn sm" onclick={() => (picked = null)} aria-label="close">✕</button>
      </div>
    {/if}
  </div>
</div>

<style>
  .chips { gap: 4px; padding: 6px 16px; }
  .pane-label .stat { text-transform: none; letter-spacing: 0; font-weight: 400; }
  .chip { height: 26px; padding: 0 10px; background: var(--accent-soft); border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent); color: var(--fg); font-family: var(--mono); font-size: 12px; border-radius: 999px; cursor: pointer; }
  .chip.off { background: transparent; border-color: var(--border); color: var(--fg-dim); text-decoration: line-through; }
  .wrap { flex: 1; overflow: auto; min-height: 0; }
  .dim { color: var(--fg-dim); padding: 12px 16px; }
  .dim.err { color: var(--red); font-family: var(--mono); font-size: 12px; }
  table { border-collapse: separate; border-spacing: 0; font-family: var(--mono); font-size: 12.5px; min-width: 100%; }
  thead th { position: sticky; top: 0; z-index: 2; background: var(--bg-panel); text-align: left; padding: 0; border-bottom: 1px solid var(--border); border-right: 1px solid var(--border); white-space: nowrap; }
  thead .frow th { top: 33px; padding: 4px; }
  th.n, td.n { width: 1%; color: var(--fg-dim); text-align: right; padding: 0 10px; }
  thead tr:first-child th { position: sticky; }
  .grip { position: absolute; top: 0; right: -3px; width: 7px; height: 100%; cursor: col-resize; z-index: 3; }
  .grip:hover, .grip.on { border-right: 2px solid var(--accent); }
  .sort { display: flex; gap: 6px; align-items: center; width: 100%; height: 32px; padding: 0 12px; background: none; border: none; color: var(--fg-bright); font: inherit; font-family: var(--sans); font-size: 12px; font-weight: 700; cursor: pointer; text-align: left; }
  th.num .sort { justify-content: flex-end; }
  .sort:hover { color: var(--fg); background: var(--bg-hover); }
  .dir { color: var(--accent); font-size: 10px; }
  [aria-sort='ascending'], [aria-sort='descending'] { box-shadow: inset 0 -2px 0 var(--accent); }
  .flt { width: 100%; min-width: 60px; height: 26px; padding: 0 8px; font-size: 12px; }
  td { height: 32px; padding: 0 12px; border-bottom: 1px solid var(--border); border-right: 1px solid var(--border); max-width: 420px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: default; }
  td.num { text-align: right; }
  tbody tr:nth-child(even) td { background: color-mix(in srgb, var(--fg) 2.5%, transparent); }
  tbody tr:hover td { background: var(--bg-hover); }
  tr.sel td { background: var(--bg-panel) !important; }
  tr.sel td.n { color: var(--accent); font-weight: 700; }
  td.on { outline: 1px solid var(--accent); outline-offset: -1px; color: var(--fg); }
  .more { padding: 12px; text-align: center; color: var(--fg-dim); display: flex; gap: 8px; justify-content: center; align-items: center; }
  .cell { display: flex; align-items: center; gap: 0; margin: 8px; border: 1px solid var(--border-strong); border-radius: var(--radius); background: var(--bg-panel); box-shadow: var(--shadow); min-height: 40px; flex-shrink: 0; }
  .cell .k { padding: 0 12px; font-size: 12px; font-weight: 600; color: var(--accent); font-family: var(--mono); border-right: 1px solid var(--border); align-self: stretch; display: flex; align-items: center; }
  .cell .v { flex: 1; padding: 8px 12px; font-family: var(--mono); white-space: pre-wrap; word-break: break-word; max-height: 30vh; overflow: auto; }
  .cell .btn { margin-right: 8px; }
</style>
