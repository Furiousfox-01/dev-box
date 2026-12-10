<script lang="ts">
  import { show } from '../lib/toast.svelte'
  import { H } from '../lib/html'
  import { lcsOps, wordDiff } from '../lib/diff'
  import { copy } from '../lib/clipboard'
  import { sortKeys } from '../lib/json'
  import { decodeNested, jqPath, idOf } from '../lib/jsonTree'
  import { diffJson, flattenDiff, openIds, searchDiff, adopt, restyle, type DRow } from '../lib/jsonDiff'
  import type { Seg } from '../lib/jsonTree'
  import { timestampIn, relative } from '../lib/time'
  import { fmtMs } from '../lib/logs'
  import { send } from '../lib/ui.svelte'
  import { ChevronRight, Copy, Link2, Search, ChevronUp, ChevronDown, Clock, ArrowLeft, ArrowRight } from '@lucide/svelte'

  import { restored, track } from '../lib/session'

  const MAXL = 4000
  const r = restored<{ a: string; b: string; view: 'side' | 'unified'; ignoreWs: boolean; ignoreCase: boolean; onlyChanges: boolean; mode: 'tree' | 'text'; sorted: boolean; nested: boolean }>('diff')
  let a = $state(r?.a ?? '')
  let b = $state(r?.b ?? '')
  // a phone can't fit two columns of code side by side
  let view: 'side' | 'unified' = $state(r?.view ?? (matchMedia('(max-width: 720px)').matches ? 'unified' : 'side'))
  let ignoreWs = $state(r?.ignoreWs ?? false)
  let ignoreCase = $state(r?.ignoreCase ?? false)
  let onlyChanges = $state(r?.onlyChanges ?? false)
  let mode: 'tree' | 'text' = $state(r?.mode ?? 'tree')
  let sorted = $state(r?.sorted ?? false)
  let nested = $state(r?.nested ?? false)
  $effect(() => track('diff', { a, b, view, ignoreWs, ignoreCase, onlyChanges, mode, sorted, nested }))

  /* ---------- JSON on both sides: structural diff ---------- */
  const asJson = (t: string): { v: unknown } | null => {
    const s = t.trim()
    if (!/^[[{]/.test(s)) return null
    try { return { v: JSON.parse(s) } } catch { return null }
  }
  const json = $derived.by(() => {
    const pa = asJson(a), pb = asJson(b)
    if (!pa || !pb) return null
    const prep = (v: unknown) => { const x = nested ? decodeNested(v, new WeakSet()) : v; return sorted ? sortKeys(x) : x }
    return { a: prep(pa.v), b: prep(pb.v) }
  })
  const tree = $derived(json ? diffJson(json.a, json.b, sorted) : null)
  const treeMode = $derived(!!tree && mode === 'tree')
  // text mode on JSON compares the formatted documents, so minified input still diffs line by line
  const textA = $derived(json ? JSON.stringify(json.a, null, 2) : a)
  const textB = $derived(json ? JSON.stringify(json.b, null, 2) : b)
  const counts = $derived.by(() => {
    const c = { added: 0, removed: 0, changed: 0 }
    const walk = (n: NonNullable<typeof tree>) => {
      if (n.status === 'added' || n.status === 'removed') return void c[n.status]++
      if (n.status === 'changed' && !n.children.length) c.changed++
      n.children.forEach(walk)
    }
    if (tree) walk(tree)
    return c
  })

  let open = $state(new Set<string>())
  $effect(() => { if (tree) open = openIds(tree, 'changes') })
  let q = $state('')
  let hi = $state(0)
  let sel: string | null = $state(null)
  let lim = $state(3000)
  let treeEl: HTMLDivElement | undefined = $state()
  const hits = $derived(tree && q.trim() ? searchDiff(tree, q.trim()) : [])
  const hitIds = $derived(new Set(hits.map((h) => idOf(h.segs))))
  $effect(() => { void hits; hi = 0 })
  const shownOpen = $derived.by(() => {
    if (!hits.length) return open
    const s = new Set(open)
    for (const h of hits.slice(0, 500)) h.segs.forEach((_, i) => s.add(idOf(h.segs.slice(0, i))))
    return s
  })
  const drows = $derived(tree ? flattenDiff(tree, shownOpen, onlyChanges) : [])
  const cur = $derived(hits.length ? idOf(hits[hi].segs) : null)
  const selRow = $derived(drows.find((x) => x.id === sel) ?? null)
  $effect(() => { const id = cur; if (id) requestAnimationFrame(() => treeEl?.querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' })) })
  const step = (d: number) => { if (hits.length) hi = (hi + d + hits.length) % hits.length }
  function toggle(row: DRow) {
    if (!row.node.children.length) return
    const n = new Set(shownOpen)
    if (row.open) n.delete(row.id)
    else n.add(row.id)
    open = n
  }
  const depth = (d: number | 'changes') => { if (tree) open = openIds(tree, d) }

  let now = $state(Date.now())
  $effect(() => { const t = setInterval(() => (now = Date.now()), 30_000); return () => clearInterval(t) })
  const box = (v: unknown) => v !== null && typeof v === 'object'
  const pv = (v: unknown): string => {
    if (v === undefined) return ''
    if (!box(v)) return JSON.stringify(v).length > 200 ? JSON.stringify(v).slice(0, 200) + '…"' : JSON.stringify(v)
    const arr = Array.isArray(v)
    const items = arr ? (v as unknown[]).slice(0, 4).map((x) => (box(x) ? (Array.isArray(x) ? '[…]' : '{…}') : JSON.stringify(x))) : Object.keys(v as object).slice(0, 4)
    const n = arr ? (v as unknown[]).length : Object.keys(v as object).length
    return (arr ? '[' : '{') + items.join(', ') + (n > 4 ? ', …' : '') + (arr ? ']' : '}')
  }
  const vcls = (v: unknown) => (v === null ? 'v-null' : box(v) ? 'v-box' : 'v-' + typeof v)
  const count = (row: DRow) => { const v = row.node.b ?? row.node.a; const n = Array.isArray(v) ? v.length : box(v) ? Object.keys(v as object).length : 0; return Array.isArray(v) ? `${n} item${n === 1 ? '' : 's'}` : `${n} key${n === 1 ? '' : 's'}` }
  function parts(str: string): [string, string, string] {
    const n = q.trim().toLowerCase()
    const i = n ? str.toLowerCase().indexOf(n) : -1
    return i < 0 ? [str, '', ''] : [str.slice(0, i), str.slice(i, i + n.length), str.slice(i + n.length)]
  }
  const stamp = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'long' }) + '\n' + new Date(ms).toISOString() + ' UTC'
  const val = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v, null, 2))
  async function cp(text: string, what: string) { if (await copy(text)) show(what + ' copied') }

  type Row = { type: 'eq' | 'del' | 'ins' | 'mod'; la?: number; lb?: number; left?: string; right?: string; h?: number; first?: boolean }
  type Hunk = { a0: number; a1: number; b0: number; b1: number }

  const norm = (s: string) => {
    let x = s
    if (ignoreWs) x = x.replace(/\s+/g, ' ').trim()
    if (ignoreCase) x = x.toLowerCase()
    return x
  }

  const model = $derived.by(() => {
    if (!a && !b) return { rows: [] as Row[], hunks: [] as Hunk[], added: 0, removed: 0, mod: 0, note: '', empty: true }
    if (treeMode) return { rows: [] as Row[], hunks: [] as Hunk[], added: 0, removed: 0, mod: 0, note: '', empty: false }
    let aL = textA.split('\n'),
      bL = textB.split('\n')
    let note = ''
    if (aL.length > MAXL || bL.length > MAXL) {
      note = 'Large input — comparing the first ' + MAXL.toLocaleString() + ' lines of each side.'
      aL = aL.slice(0, MAXL)
      bL = bL.slice(0, MAXL)
    }
    const ops = lcsOps(aL.map(norm), bL.map(norm))
    const rows: Row[] = []
    let pend: typeof ops = []
    const flush = () => {
      const d = pend.filter((o) => o.t === 'del') as Extract<(typeof ops)[number], { t: 'del' }>[]
      const n = pend.filter((o) => o.t === 'ins') as Extract<(typeof ops)[number], { t: 'ins' }>[]
      const k = Math.max(d.length, n.length)
      for (let x = 0; x < k; x++) {
        const dd = d[x],
          nn = n[x]
        if (dd && nn) rows.push({ type: 'mod', la: dd.a, lb: nn.b, left: aL[dd.a], right: bL[nn.b] })
        else if (dd) rows.push({ type: 'del', la: dd.a, left: aL[dd.a] })
        else rows.push({ type: 'ins', lb: nn.b, right: bL[nn.b] })
      }
      pend = []
    }
    ops.forEach((o) => {
      if (o.t === 'eq') {
        flush()
        rows.push({ type: 'eq', la: o.a, lb: o.b, left: aL[o.a], right: bL[o.b] })
      } else pend.push(o)
    })
    flush()
    // group runs of changed rows into hunks: line ranges [a0,a1) / [b0,b1) that a revert swaps
    const hunks: Hunk[] = []
    let ca = 0, cb = 0, cur: Hunk | null = null
    for (const r of rows) {
      if (r.type === 'eq') { cur = null; ca = r.la! + 1; cb = r.lb! + 1; continue }
      if (!cur) { cur = { a0: ca, a1: ca, b0: cb, b1: cb }; hunks.push(cur); r.first = true }
      r.h = hunks.length - 1
      if (r.la != null) cur.a1 = ca = r.la + 1
      if (r.lb != null) cur.b1 = cb = r.lb + 1
    }
    const added = rows.filter((r) => r.type === 'ins').length
    const removed = rows.filter((r) => r.type === 'del').length
    const mod = rows.filter((r) => r.type === 'mod').length
    return { rows, hunks, added, removed, mod, note, empty: false }
  })

  const shown = $derived(onlyChanges ? model.rows.filter((r) => r.type !== 'eq') : model.rows)

  // text-mode revert writes formatted JSON back; with nested strings decoded that would change the data
  const canRevert = $derived(!(json && nested))
  const acts = (r: Row) =>
    r.first && canRevert
      ? `<span class="hunk-acts"><button data-h="${r.h}" data-use="A" title="make B match A here">← use A</button><button data-h="${r.h}" data-use="B" title="make A match B here">use B →</button></span>`
      : ''
  function renderSide(rows: Row[]): string {
    let h = '<table class="diff-table diff-side"><tbody>'
    for (const r of rows) {
      let L = '',
        R = ''
      if (r.type === 'mod') {
        const w = wordDiff(r.left!, r.right!)
        L = '<span class="diff-left">' + w.left + '</span>'
        R = '<span class="diff-right">' + w.right + '</span>'
      } else {
        L = r.left != null ? H(r.left) : ''
        R = r.right != null ? H(r.right) : ''
      }
      const leftEmpty = r.type === 'ins',
        rightEmpty = r.type === 'del'
      h +=
        '<tr class="diff-row ' + r.type + '">' +
        '<td class="diff-ln">' + (r.la != null ? r.la + 1 : '') + '</td>' +
        '<td class="diff-code' + (leftEmpty ? ' empty' : '') + '">' + (leftEmpty ? '' : L) + '</td>' +
        '<td class="diff-ln">' + (r.lb != null ? r.lb + 1 : '') + '</td>' +
        '<td class="diff-code' + (rightEmpty ? ' empty' : '') + '">' + (rightEmpty ? '' : R) + acts(r) + '</td></tr>'
    }
    return h + '</tbody></table>'
  }
  function renderUnified(rows: Row[]): string {
    let h = '<table class="diff-table"><tbody>'
    for (const r of rows) {
      if (r.type === 'mod') {
        const w = wordDiff(r.left!, r.right!)
        h += '<tr class="diff-row del"><td class="diff-ln">' + (r.la! + 1) + '</td><td class="diff-ln"></td><td class="diff-sign">−</td><td class="diff-code diff-left">' + w.left + acts(r) + '</td></tr>'
        h += '<tr class="diff-row ins"><td class="diff-ln"></td><td class="diff-ln">' + (r.lb! + 1) + '</td><td class="diff-sign">+</td><td class="diff-code diff-right">' + w.right + '</td></tr>'
      } else {
        const sign = r.type === 'del' ? '−' : r.type === 'ins' ? '+' : ' '
        const code = r.type === 'del' ? r.left : r.type === 'ins' ? r.right : r.left
        h += '<tr class="diff-row ' + r.type + '"><td class="diff-ln">' + (r.la != null ? r.la + 1 : '') + '</td><td class="diff-ln">' + (r.lb != null ? r.lb + 1 : '') + '</td><td class="diff-sign">' + sign + '</td><td class="diff-code">' + H(code != null ? code : '') + acts(r) + '</td></tr>'
      }
    }
    return h + '</tbody></table>'
  }

  const body = $derived(view === 'side' ? renderSide(shown) : renderUnified(shown))

  /** Text hunk revert: one side's lines replace the other's for hunk `i`. */
  function useHunk(i: number, side: 'A' | 'B') {
    const hk = model.hunks[i]
    if (!hk) return
    const aL = textA.split('\n'), bL = textB.split('\n')
    const [pa, pb] = [a, b]
    if (side === 'A') { bL.splice(hk.b0, hk.b1 - hk.b0, ...aL.slice(hk.a0, hk.a1)); b = bL.join('\n') }
    else { aL.splice(hk.a0, hk.a1 - hk.a0, ...bL.slice(hk.b0, hk.b1)); a = aL.join('\n') }
    show(side === 'A' ? 'B now matches A there' : 'A now matches B there', () => ((a = pa), (b = pb)))
  }
  function hunkClick(e: MouseEvent) {
    const t = (e.target as HTMLElement).closest<HTMLElement>('.hunk-acts button')
    if (t) useHunk(+t.dataset.h!, t.dataset.use as 'A' | 'B')
  }
  /** Tree revert: make one side's node equal the other's (raw input, so decoded strings re-encode). */
  function useNode(segs: Seg[], side: 'A' | 'B') {
    const pa = asJson(a), pb = asJson(b)
    if (!pa || !pb) return
    const [oa, ob] = [a, b]
    if (side === 'A') b = restyle(adopt(pa.v, pb.v, segs), b)
    else a = restyle(adopt(pb.v, pa.v, segs), a)
    show(`${side === 'A' ? 'B' : 'A'} now matches ${side} at ${jqPath(segs)}`, () => ((a = oa), (b = ob)))
  }
  function swap() {
    ;[a, b] = [b, a]
  }
  function clear() {
    const [pa, pb] = [a, b]
    a = ''
    b = ''
    if (pa || pb) show('input cleared', () => ((a = pa), (b = pb)))
  }
  function sampleJson() {
    const t = Date.now() - 5 * 3600e3
    a = JSON.stringify({ order_id: 'ord_8F2K19QX', status: 'PENDING_VBV', amount: 1499, currency: 'INR', updated_at: new Date(t).toISOString(), gateway: { name: 'RUPAY', priority: 1, timeout_ms: 2000 }, txns: [{ txn_id: 'txn_01', status: 'AUTHENTICATION_FAILED', error: '{"errCode":"NTS_503","errMessage":"Failed reading"}' }], offers: [], udf1: 'legacy' }, null, 2)
    b = JSON.stringify({ order_id: 'ord_8F2K19QX', status: 'CHARGED', amount: 1499, currency: 'INR', updated_at: new Date(t + 7 * 60e3).toISOString(), gateway: { name: 'HDFC', priority: 2, timeout_ms: 2000 }, txns: [{ txn_id: 'txn_01', status: 'AUTHENTICATION_FAILED', error: '{"errCode":"NTS_504","errMessage":"Failed reading"}' }, { txn_id: 'txn_02', status: 'CHARGED', latency_ms: 281 }], offers: [], refund: null })
  }
  function sample() {
    a = ['function tap(sdk){', '  const amt = 100;', '  return sdk.emv.authorize(amt);', '}', '', '// legacy path', 'const retries = 3;'].join('\n')
    b = ['function tap(sdk, opts){', '  const amt = opts.amount;', '  return sdk.emv.authorize(amt, opts);', '}', '', 'const retries = 5;', 'const timeout = 2000;'].join('\n')
  }
</script>

<div class="toolbar">
  {#if tree}
    <div class="seg" title="both sides are JSON">
      <button class:active={mode === 'tree'} onclick={() => (mode = 'tree')}>JSON tree</button>
      <button class:active={mode === 'text'} onclick={() => (mode = 'text')}>text</button>
    </div>
    <label class="chk"><input type="checkbox" bind:checked={sorted} /> sort keys</label>
    <label class="chk" title="compare strings that contain JSON as objects"><input type="checkbox" bind:checked={nested} /> decode nested JSON</label>
  {/if}
  {#if !treeMode}
    <div class="seg">
      <button class:active={view === 'side'} onclick={() => (view = 'side')}>side-by-side</button>
      <button class:active={view === 'unified'} onclick={() => (view = 'unified')}>unified</button>
    </div>
    <label class="chk"><input type="checkbox" bind:checked={ignoreWs} /> ignore whitespace</label>
    <label class="chk"><input type="checkbox" bind:checked={ignoreCase} /> ignore case</label>
  {/if}
  <label class="chk"><input type="checkbox" bind:checked={onlyChanges} /> only changes</label>
  <button class="btn" onclick={swap}>swap</button>
  <button class="btn" onclick={sample}>sample</button>
  <button class="btn" onclick={sampleJson}>JSON sample</button>
  <button class="btn" onclick={clear}>clear</button>
  <span class="stat diff-stat" style="margin-left:auto;">
    {#if treeMode}
      <span class="add">+{counts.added}</span> &nbsp;<span class="rem">−{counts.removed}</span> &nbsp;<span class="chg">~{counts.changed}</span>
    {:else}
      <span class="add">+{model.added + model.mod}</span> &nbsp;
      <span class="rem">−{model.removed + model.mod}</span>
    {/if}
  </span>
</div>

<div class="diff-inputs">
  <div class="pane"><div class="pane-label">original (A)</div><textarea bind:value={a} spellcheck="false" placeholder="paste the original text…"></textarea></div>
  <div class="pane"><div class="pane-label">changed (B)</div><textarea bind:value={b} spellcheck="false" placeholder="paste the changed text…"></textarea></div>
</div>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="diff-result" class:is-tree={treeMode} onclick={hunkClick}>
  {#if treeMode && tree}
    <div class="jt-bar">
      <label class="jt-find">
        <Search size={13} />
        <input type="text" bind:value={q} spellcheck="false" placeholder="find keys & values" onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1) } }} />
        {#if q.trim()}<span class="jt-n">{hits.length ? hi + 1 : 0}/{hits.length}</span>{/if}
      </label>
      <button class="icon" disabled={!hits.length} onclick={() => step(-1)} aria-label="previous match"><ChevronUp size={14} /></button>
      <button class="icon" disabled={!hits.length} onclick={() => step(1)} aria-label="next match"><ChevronDown size={14} /></button>
      <span class="grow"></span>
      <span class="jt-lbl">open</span>
      <div class="seg sm" role="group" aria-label="expand">
        <button onclick={() => depth('changes')} title="open every node that holds a change">changes</button>
        <button onclick={() => depth(0)} title="collapse all">0</button>
        {#each [1, 2, 3] as d}<button onclick={() => depth(d)}>{d}</button>{/each}
        <button onclick={() => depth(Infinity)} title="expand everything">all</button>
      </div>
    </div>
    {#if !tree.changes}
      <div class="diff-same">✓ The two JSON documents are equal{sorted ? '' : ' (key order aside)'}.</div>
    {:else}
      <div class="jt" bind:this={treeEl} role="tree" aria-label="JSON diff">
        {#each drows.slice(0, lim) as row (row.id)}
          {@const n = row.node}
          {@const kids = n.children.length > 0}
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <div class="jr s-{n.status}" class:sel={sel === row.id} class:hit={hitIds.has(row.id)} class:cur={cur === row.id} data-id={row.id} role="treeitem" tabindex="-1" aria-selected={sel === row.id} aria-expanded={kids ? row.open : undefined} style:--d={row.depth} onclick={() => (sel = row.id)} ondblclick={() => toggle(row)}>
            {#if kids}
              <button class="tw" class:open={row.open} tabindex="-1" aria-label={row.open ? 'fold' : 'unfold'} onclick={(e) => { e.stopPropagation(); sel = row.id; toggle(row) }}><ChevronRight size={13} /></button>
            {:else}<span class="tw"></span>{/if}
            <span class="sg">{n.status === 'added' ? '+' : n.status === 'removed' ? '−' : n.status === 'changed' && !kids ? '~' : ''}</span>
            {#if n.key !== null}
              {@const [x, m, y] = parts(String(n.key))}
              {#if typeof n.key === 'number'}<span class="ji">{n.key}</span>{:else}<span class="jk">{x}{#if m}<mark>{m}</mark>{/if}{y}</span>{/if}<span class="jc">:</span>
            {/if}
            {#if kids && row.open}
              <span class="jbr">{Array.isArray(n.b ?? n.a) ? '[' : '{'}</span><span class="jcount">{count(row)}</span>
            {:else if n.status === 'changed' && !kids}
              {@const [x1, m1, y1] = parts(pv(n.a))}
              {@const [x2, m2, y2] = parts(pv(n.b))}
              <span class="old {vcls(n.a)}">{x1}{#if m1}<mark>{m1}</mark>{/if}{y1}</span><span class="arrow">→</span><span class="new {vcls(n.b)}">{x2}{#if m2}<mark>{m2}</mark>{/if}{y2}</span>
            {:else}
              {@const v = n.status === 'removed' ? n.a : n.b}
              {@const [x, m, y] = parts(pv(v))}
              <span class={box(v) ? 'jpv' : vcls(v)}>{x}{#if m}<mark>{m}</mark>{/if}{y}</span>
              {#if kids}<span class="jcount">{count(row)}</span>{/if}
            {/if}
            {#if kids && n.status === 'changed'}<span class="jchg">{n.changes} change{n.changes === 1 ? '' : 's'}</span>{/if}
            {#if !kids}
              {@const ta = timestampIn(n.key, n.a)}
              {@const tb = timestampIn(n.key, n.b)}
              {@const t = n.status === 'removed' ? ta : tb}
              {#if t !== null}
                <button class="jtime" class:future={t > now} title={stamp(t) + '\nclick to open in Time'} onclick={(e) => { e.stopPropagation(); send('time', String(n.status === 'removed' ? n.a : n.b)) }}><Clock size={11} />{relative(t, now)}</button>
              {/if}
              {#if n.status === 'changed' && ta !== null && tb !== null}
                <span class="jdelta" title="B minus A">{tb >= ta ? '+' : '−'}{fmtMs(Math.abs(tb - ta))}</span>
              {/if}
            {/if}
            <span class="jacts">
              {#if n.status !== 'same'}
                <button class="txt use" onclick={(e) => { e.stopPropagation(); useNode(n.segs, 'A') }} title="make B match A here"><ArrowLeft size={12} />use A</button>
                <button class="txt use" onclick={(e) => { e.stopPropagation(); useNode(n.segs, 'B') }} title="make A match B here">use B<ArrowRight size={12} /></button>
              {/if}
              <button onclick={(e) => { e.stopPropagation(); cp(jqPath(n.segs), 'path') }} aria-label="copy path" title="copy path {jqPath(n.segs)}"><Link2 size={13} /></button>
              {#if n.a !== undefined}<button class="txt" onclick={(e) => { e.stopPropagation(); cp(val(n.a), 'A value') }} title="copy A value"><Copy size={12} />A</button>{/if}
              {#if n.b !== undefined}<button class="txt" onclick={(e) => { e.stopPropagation(); cp(val(n.b), 'B value') }} title="copy B value"><Copy size={12} />B</button>{/if}
            </span>
          </div>
        {/each}
        {#if drows.length > lim}<div class="jmore">{(drows.length - lim).toLocaleString()} more rows <button class="btn sm" onclick={() => (lim += 5000)}>show more</button></div>{/if}
      </div>
      <div class="jt-path">
        {#if selRow}
          <code>{jqPath(selRow.node.segs)}</code><span class="dim">{selRow.node.status}</span><span class="grow"></span>
          <button class="btn sm ghost" onclick={() => cp(jqPath(selRow.node.segs), 'path')}>copy path</button>
        {:else}
          <span class="dim">+ added in B · − removed from B · ~ changed · hover a change to use A or B · double-click to fold</span>
        {/if}
      </div>
    {/if}
  {:else if model.empty}
    <div class="diff-empty">Paste text in both panes to see the differences.</div>
  {:else}
    {#if model.note}<div class="diff-note">{model.note}</div>{/if}
    {#if model.added + model.removed + model.mod === 0}
      <div class="diff-same">✓ The two texts are identical{ignoreWs || ignoreCase ? ' (under the chosen ignore options)' : ''}.</div>
    {:else}
      {@html body}
    {/if}
  {/if}
</div>

<style>
  .diff-inputs { display: flex; min-height: 0; flex: 0 0 40%; border-bottom: 1px solid var(--border); }
  .diff-inputs > .pane { flex: 1; display: flex; flex-direction: column; min-width: 0; border-right: 1px solid var(--border); }
  .diff-inputs > .pane:last-child { border-right: none; }
  .diff-inputs textarea { flex: 1; border: none; border-radius: 0; resize: none; padding: 10px 12px; line-height: 1.5; background: var(--bg); }
  .diff-result { flex: 1; overflow: auto; }
  .diff-empty { padding: 30px; text-align: center; color: var(--fg-dim); }
  .diff-note { padding: 8px 12px; color: var(--yellow); background: color-mix(in srgb, var(--yellow) 8%, transparent); border-bottom: 1px solid var(--border); font-size: 11.5px; }
  .diff-same { padding: 16px; text-align: center; color: var(--green); }
  .diff-stat :global(.add) { color: var(--green); }
  .diff-stat :global(.rem) { color: var(--red); }

  /* diff table — :global because the markup is injected via {@html} */
  .diff-result :global(.diff-table) { width: 100%; border-collapse: collapse; font-size: 12.5px; font-family: var(--mono); }
  .diff-result :global(.diff-table td) { padding: 1px 8px; vertical-align: top; white-space: pre-wrap; word-break: break-word; }
  .diff-result :global(.diff-ln) { width: 46px; min-width: 46px; text-align: right; color: var(--fg-dim); user-select: none; background: var(--bg-alt); border-right: 1px solid var(--border); padding: 1px 6px; }
  .diff-result :global(.diff-sign) { width: 18px; min-width: 18px; text-align: center; color: var(--fg-dim); user-select: none; }
  .diff-result :global(.diff-code) { width: 50%; }
  .diff-result :global(.diff-row.del td.diff-code) { background: color-mix(in srgb, var(--red) 12%, transparent); }
  .diff-result :global(.diff-row.ins td.diff-code) { background: color-mix(in srgb, var(--green) 12%, transparent); }
  .diff-result :global(.diff-row.mod td.diff-code) { background: color-mix(in srgb, var(--yellow) 10%, transparent); }
  .diff-result :global(.diff-row.del .diff-sign) { color: var(--red); }
  .diff-result :global(.diff-row.ins .diff-sign) { color: var(--green); }
  .diff-result :global(.diff-code.empty) { background: repeating-linear-gradient(45deg, transparent, transparent 6px, color-mix(in srgb, var(--fg-dim) 8%, transparent) 6px, color-mix(in srgb, var(--fg-dim) 8%, transparent) 12px) !important; }
  .diff-result :global(.dchg) { border-radius: 2px; padding: 0 1px; }
  .diff-result :global(.diff-row.del .dchg), .diff-result :global(.diff-row.mod .diff-left .dchg) { background: color-mix(in srgb, var(--red) 32%, transparent); }
  .diff-result :global(.diff-row.ins .dchg), .diff-result :global(.diff-row.mod .diff-right .dchg) { background: color-mix(in srgb, var(--green) 32%, transparent); }
  @media (max-width: 720px) {
    .diff-inputs { flex-direction: column; }
    .diff-inputs > .pane { border-right: none; border-bottom: 1px solid var(--border); min-height: 30vh; }
  }
  /* JSON tree diff */
  .diff-result.is-tree { display: flex; flex-direction: column; overflow: hidden; }
  .diff-stat .chg { color: var(--yellow); }
  .grow { flex: 1; }
  .dim { color: var(--fg-dim); }
  .seg.sm :global(button) { height: 24px; padding: 0 9px; font-size: 12px; }
  .jt-bar { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-bottom: 1px solid var(--border); flex-wrap: wrap; }
  .jt-find { display: flex; align-items: center; gap: 6px; flex: 1 1 200px; max-width: 320px; height: 28px; padding: 0 8px; background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--radius-sm); color: var(--fg-dim); min-width: 0; }
  .jt-find:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px var(--ring); }
  .jt-find input { flex: 1; min-width: 0; border: none; background: none; padding: 0; height: 26px; box-shadow: none !important; font-size: 12.5px; }
  .jt-n, .jt-lbl { font-size: 11.5px; color: var(--fg-dim); font-variant-numeric: tabular-nums; }
  .icon { display: grid; place-items: center; width: 26px; height: 26px; border: none; border-radius: var(--radius-sm); background: none; color: var(--fg-dim); cursor: pointer; }
  .icon:hover:not(:disabled) { background: var(--bg-hover); color: var(--fg); }
  .icon:disabled { opacity: 0.4; cursor: default; }
  .jt { flex: 1; overflow: auto; padding: 8px 0 16px; font-family: var(--mono); font-size: 12.5px; line-height: 1; }
  .jr { position: relative; display: flex; align-items: center; gap: 4px; height: 26px; padding: 0 10px 0 calc(8px + var(--d) * 18px); white-space: nowrap; cursor: default; }
  .jr::before { content: ''; position: absolute; inset: 0 auto 0 0; width: calc(8px + var(--d) * 18px); background: repeating-linear-gradient(to right, transparent 0 16px, var(--border) 16px 17px, transparent 17px 18px); background-position: 8px 0; background-size: calc(var(--d) * 18px) 100%; background-repeat: no-repeat; pointer-events: none; }
  .jr:hover { background: var(--bg-hover); }
  .jr.s-added { background: color-mix(in srgb, var(--green) 10%, transparent); }
  .jr.s-removed { background: color-mix(in srgb, var(--red) 10%, transparent); }
  .jr.s-changed:not(:has(.tw.open)):not(:has(.jcount)) { background: color-mix(in srgb, var(--yellow) 9%, transparent); }
  .jr.hit { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--yellow) 50%, transparent); }
  .jr.cur { box-shadow: inset 0 0 0 1.5px var(--yellow); }
  .jr.sel { background: var(--accent-soft); }
  .sg { width: 10px; flex-shrink: 0; text-align: center; font-weight: 700; }
  .s-added .sg { color: var(--green); }
  .s-removed .sg { color: var(--red); }
  .s-changed .sg { color: var(--yellow); }
  .s-removed .jk, .s-removed .v-string, .s-removed .v-number, .s-removed .v-boolean, .s-removed .jpv { text-decoration: line-through; text-decoration-color: color-mix(in srgb, var(--red) 60%, transparent); }
  .tw { display: grid; place-items: center; width: 16px; height: 16px; flex-shrink: 0; padding: 0; border: none; border-radius: 4px; background: none; color: var(--fg-dim); cursor: pointer; }
  .tw :global(svg) { transition: transform 0.12s; }
  .tw.open :global(svg) { transform: rotate(90deg); }
  button.tw:hover { background: var(--surface-2); color: var(--fg); }
  .ji, .jc, .jbr, .jpv { color: var(--fg-dim); }
  .jc { margin-right: 4px; }
  .jpv { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .jcount, .jchg, .jdelta { flex-shrink: 0; margin-left: 6px; padding: 2px 6px; border-radius: 999px; font-family: var(--sans); font-size: 10.5px; font-weight: 500; }
  .jcount { background: var(--surface-2); color: var(--fg-dim); }
  .jchg { background: color-mix(in srgb, var(--yellow) 14%, transparent); color: var(--yellow); font-weight: 600; }
  .jdelta { background: color-mix(in srgb, var(--yellow) 14%, transparent); color: var(--yellow); font-variant-numeric: tabular-nums; }
  .v-string { color: var(--green); overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .v-number { color: var(--orange); }
  .v-boolean { color: var(--cyan); }
  .v-null { color: var(--fg-dim); font-style: italic; }
  .v-box { color: var(--fg-dim); }
  .old { padding: 1px 4px; border-radius: 3px; background: color-mix(in srgb, var(--red) 16%, transparent); text-decoration: line-through; text-decoration-color: color-mix(in srgb, var(--red) 60%, transparent); overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .new { padding: 1px 4px; border-radius: 3px; background: color-mix(in srgb, var(--green) 16%, transparent); overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .arrow { color: var(--fg-dim); margin: 0 6px; flex-shrink: 0; }
  mark { background: color-mix(in srgb, var(--yellow) 45%, transparent); color: inherit; border-radius: 2px; }
  .jtime { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; height: 18px; margin-left: 8px; padding: 0 7px; border: none; border-radius: 999px; background: var(--surface-2); color: var(--fg-dim); font-family: var(--sans); font-size: 10.5px; font-weight: 500; cursor: pointer; }
  .jtime:hover, .jtime.future { background: var(--accent-soft); color: var(--accent); }
  .jacts { display: none; margin-left: auto; padding-left: 12px; gap: 2px; flex-shrink: 0; }
  .jr:hover .jacts, .jr.sel .jacts { display: flex; }
  .jacts button { display: inline-flex; align-items: center; justify-content: center; gap: 3px; min-width: 22px; height: 22px; padding: 0 4px; border: none; border-radius: 4px; background: none; color: var(--fg-dim); font-family: var(--sans); font-size: 11px; font-weight: 600; cursor: pointer; }
  .jacts button:hover { background: var(--surface-2); color: var(--fg); }
  .jacts .use { color: var(--accent); }
  .jacts .use:hover { background: var(--accent-soft); color: var(--accent); }
  .diff-result :global(td.diff-code) { position: relative; }
  .diff-result :global(.hunk-acts) { position: absolute; top: 0; right: 4px; display: none; gap: 2px; }
  .diff-result :global(tr.diff-row:hover .hunk-acts) { display: flex; }
  .diff-result :global(.hunk-acts button) { height: 20px; padding: 0 7px; border: 1px solid var(--border-strong); border-radius: 5px; background: var(--bg-panel); color: var(--accent); font-family: var(--sans); font-size: 11px; font-weight: 600; cursor: pointer; box-shadow: var(--shadow); }
  .diff-result :global(.hunk-acts button:hover) { background: var(--accent-soft); }
  .jmore { display: flex; gap: 8px; align-items: center; justify-content: center; padding: 12px; color: var(--fg-dim); font-family: var(--sans); font-size: 12px; }
  .jt-path { display: flex; align-items: center; gap: 8px; min-height: 36px; padding: 4px 10px 4px 16px; border-top: 1px solid var(--border); font-size: 12px; overflow: hidden; white-space: nowrap; }
  .jt-path code { color: var(--accent); font-size: 12px; overflow: hidden; text-overflow: ellipsis; }
  .jt-path .dim { overflow: hidden; text-overflow: ellipsis; }
  @media (max-width: 720px) {
    .jr { height: 32px; }
    .jr:not(.sel) .jacts { display: none !important; }
  }
  @media (hover: none) { .diff-result :global(.hunk-acts) { display: flex; } }
</style>
