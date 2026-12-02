<script lang="ts">
  import { show } from '../lib/toast.svelte'
  import { H } from '../lib/html'
  import { lcsOps, wordDiff } from '../lib/diff'

  import { restored, track } from '../lib/session'

  const MAXL = 4000
  const r = restored<{ a: string; b: string; view: 'side' | 'unified'; ignoreWs: boolean; ignoreCase: boolean; onlyChanges: boolean }>('diff')
  let a = $state(r?.a ?? '')
  let b = $state(r?.b ?? '')
  // a phone can't fit two columns of code side by side
  let view: 'side' | 'unified' = $state(r?.view ?? (matchMedia('(max-width: 720px)').matches ? 'unified' : 'side'))
  let ignoreWs = $state(r?.ignoreWs ?? false)
  let ignoreCase = $state(r?.ignoreCase ?? false)
  let onlyChanges = $state(r?.onlyChanges ?? false)
  $effect(() => track('diff', { a, b, view, ignoreWs, ignoreCase, onlyChanges }))

  type Row = { type: 'eq' | 'del' | 'ins' | 'mod'; la?: number; lb?: number; left?: string; right?: string }

  const norm = (s: string) => {
    let x = s
    if (ignoreWs) x = x.replace(/\s+/g, ' ').trim()
    if (ignoreCase) x = x.toLowerCase()
    return x
  }

  const model = $derived.by(() => {
    if (!a && !b) return { rows: [] as Row[], added: 0, removed: 0, mod: 0, note: '', empty: true }
    let aL = a.split('\n'),
      bL = b.split('\n')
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
    const added = rows.filter((r) => r.type === 'ins').length
    const removed = rows.filter((r) => r.type === 'del').length
    const mod = rows.filter((r) => r.type === 'mod').length
    return { rows, added, removed, mod, note, empty: false }
  })

  const shown = $derived(onlyChanges ? model.rows.filter((r) => r.type !== 'eq') : model.rows)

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
        '<td class="diff-code' + (rightEmpty ? ' empty' : '') + '">' + (rightEmpty ? '' : R) + '</td></tr>'
    }
    return h + '</tbody></table>'
  }
  function renderUnified(rows: Row[]): string {
    let h = '<table class="diff-table"><tbody>'
    for (const r of rows) {
      if (r.type === 'mod') {
        const w = wordDiff(r.left!, r.right!)
        h += '<tr class="diff-row del"><td class="diff-ln">' + (r.la! + 1) + '</td><td class="diff-ln"></td><td class="diff-sign">−</td><td class="diff-code diff-left">' + w.left + '</td></tr>'
        h += '<tr class="diff-row ins"><td class="diff-ln"></td><td class="diff-ln">' + (r.lb! + 1) + '</td><td class="diff-sign">+</td><td class="diff-code diff-right">' + w.right + '</td></tr>'
      } else {
        const sign = r.type === 'del' ? '−' : r.type === 'ins' ? '+' : ' '
        const code = r.type === 'del' ? r.left : r.type === 'ins' ? r.right : r.left
        h += '<tr class="diff-row ' + r.type + '"><td class="diff-ln">' + (r.la != null ? r.la + 1 : '') + '</td><td class="diff-ln">' + (r.lb != null ? r.lb + 1 : '') + '</td><td class="diff-sign">' + sign + '</td><td class="diff-code">' + H(code != null ? code : '') + '</td></tr>'
      }
    }
    return h + '</tbody></table>'
  }

  const body = $derived(view === 'side' ? renderSide(shown) : renderUnified(shown))

  function swap() {
    ;[a, b] = [b, a]
  }
  function clear() {
    const [pa, pb] = [a, b]
    a = ''
    b = ''
    if (pa || pb) show('input cleared', () => ((a = pa), (b = pb)))
  }
  function sample() {
    a = ['function tap(sdk){', '  const amt = 100;', '  return sdk.emv.authorize(amt);', '}', '', '// legacy path', 'const retries = 3;'].join('\n')
    b = ['function tap(sdk, opts){', '  const amt = opts.amount;', '  return sdk.emv.authorize(amt, opts);', '}', '', 'const retries = 5;', 'const timeout = 2000;'].join('\n')
  }
</script>

<div class="toolbar">
  <div class="seg">
    <button class:active={view === 'side'} onclick={() => (view = 'side')}>side-by-side</button>
    <button class:active={view === 'unified'} onclick={() => (view = 'unified')}>unified</button>
  </div>
  <label class="chk"><input type="checkbox" bind:checked={ignoreWs} /> ignore whitespace</label>
  <label class="chk"><input type="checkbox" bind:checked={ignoreCase} /> ignore case</label>
  <label class="chk"><input type="checkbox" bind:checked={onlyChanges} /> only changes</label>
  <button class="btn" onclick={swap}>swap</button>
  <button class="btn" onclick={sample}>sample</button>
  <button class="btn" onclick={clear}>clear</button>
  <span class="stat diff-stat" style="margin-left:auto;">
    <span class="add">+{model.added + model.mod}</span> &nbsp;
    <span class="rem">−{model.removed + model.mod}</span>
  </span>
</div>

<div class="diff-inputs">
  <div class="pane"><div class="pane-label">original (A)</div><textarea bind:value={a} spellcheck="false" placeholder="paste the original text…"></textarea></div>
  <div class="pane"><div class="pane-label">changed (B)</div><textarea bind:value={b} spellcheck="false" placeholder="paste the changed text…"></textarea></div>
</div>

<div class="diff-result">
  {#if model.empty}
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
</style>
