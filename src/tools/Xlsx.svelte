<script lang="ts">
  import { Sheet } from '@lucide/svelte'
  import { cleared } from '../lib/toast.svelte'
  import { parse, format, type Delim } from '../lib/columns'
  import { buildXlsx, readXlsx, colName, cleanSheetName, type Cell } from '../lib/xlsx'
  import { saveBlob } from '../lib/png'
  import { restored, track } from '../lib/session'

  const SHOW = 500
  const r = restored<{ text: string; delim: Delim; header: boolean; sheet: string; name: string }>('xlsx')
  let text = $state(r?.text ?? '')
  let delim = $state<Delim>(r?.delim ?? 'auto')
  let header = $state(r?.header ?? true)
  let sheet = $state(r?.sheet ?? 'Sheet1')
  let name = $state(r?.name ?? 'data')
  let err = $state('')
  let bytes = $state<Uint8Array | null>(null)
  let grid = $state<{ name: string; rows: Cell[][] } | null>(null)
  let pick = $state<{ r: number; c: number } | null>(null)
  $effect(() => {
    void grid
    pick = null // a new sheet: drop the old selection
  })
  $effect(() => track('xlsx', { text, delim, header, sheet, name }))

  // The preview is read back out of the generated file, so what you see is what the file holds.
  $effect(() => {
    const [t, d, h, s] = [text, delim, header, sheet]
    const timer = setTimeout(() => {
      if (!t.trim()) return void ([bytes, grid, err] = [null, null, ''])
      try {
        const b = buildXlsx(parse(t, d).rows, h, s)
        ;[bytes, grid, err] = [b, readXlsx(b), '']
      } catch (e) {
        ;[bytes, grid, err] = [null, null, e instanceof Error ? e.message : String(e)]
      }
    }, 250)
    return () => clearTimeout(timer)
  })

  const width = $derived(Math.max(0, ...(grid?.rows ?? []).map((x) => x.length)))
  const save = () => bytes && saveBlob(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), (name.trim() || 'data') + '.xlsx')

  async function openFile(f: File | undefined) {
    if (!f) return
    err = ''
    try {
      if (/\.xlsx$/i.test(f.name)) {
        const { name: sn, rows } = readXlsx(new Uint8Array(await f.arrayBuffer()))
        const cells = rows.map((x) => x.map((c) => c.v))
        text = format(cells[0] ?? [], cells.slice(1), 'csv').text
        sheet = cleanSheetName(sn)
        delim = ','
      } else {
        text = await f.text()
      }
      name = f.name.replace(/\.\w+$/, '')
    } catch (e) {
      err = e instanceof Error ? e.message : String(e)
    }
  }
  const sample = () => (text = 'id,name,city,amount,joined\n001,Ann Lee,Pune,1250.50,2024-03-01\n002,"Bo, Jr.",Delhi,980,2024-03-02\n003,Cy,"Mumbai\nWest",15,2024-03-05\n')
</script>

<div class="toolbar">
  <label class="btn">
    open .csv / .xlsx…
    <input type="file" accept=".csv,.tsv,.txt,.xlsx" hidden onchange={(e) => openFile(e.currentTarget.files?.[0])} />
  </label>
  <label class="fld" style="flex-direction:row;align-items:center;gap:6px;">
    delimiter
    <select bind:value={delim} style="width:auto;">
      <option value="auto">auto</option>
      <option value=",">comma</option>
      <option value={'\t'}>tab</option>
      <option value=";">semicolon</option>
      <option value="|">pipe</option>
    </select>
  </label>
  <label class="chk"><input type="checkbox" bind:checked={header} /> first row is a header</label>
  <label class="fld" style="flex-direction:row;align-items:center;gap:6px;">
    sheet <input type="text" bind:value={sheet} spellcheck="false" style="width:110px;padding:6px 10px;" />
  </label>
  <button class="btn" onclick={sample}>sample</button>
  <button class="btn" onclick={() => (text = cleared(text, (v) => (text = v)))}>clear</button>
  <div style="flex:1"></div>
  <input type="text" bind:value={name} spellcheck="false" style="width:120px;padding:6px 10px;" aria-label="file name" />
  <button class="btn primary" disabled={!bytes} onclick={save}>save .xlsx</button>
</div>

<div class="split">
  <div class="pane" style="flex:0.8" ondragover={(e) => e.preventDefault()} ondrop={(e) => { e.preventDefault(); openFile(e.dataTransfer?.files?.[0]) }} role="region">
    <div class="pane-label">CSV (paste, drop a file, or open one)</div>
    <textarea bind:value={text} spellcheck="false" placeholder="paste CSV / TSV…"></textarea>
    <div class="msgline" class:err={!!err}>{err}</div>
  </div>
  <div class="pane">
    <div class="pane-label">xlsx preview <span class="grow"></span>{#if grid && bytes}{grid.rows.length.toLocaleString()} rows × {width} cols · {(bytes.length / 1024).toFixed(1)} KB{/if}</div>
    {#if grid}
      {@const v = pick ? (grid.rows[pick.r]?.[pick.c]?.v ?? '') : ''}
      <div class="fx">
        <span class="ref">{pick ? colName(pick.c) + (pick.r + 1) : '—'}</span>
        <span class="fxv" class:dim={!pick}>{pick ? v || '(empty)' : 'click a cell'}</span>
      </div>
    {/if}
    <div class="sheet">
      {#if grid}
        <table>
          <thead>
            <tr><th class="rn"></th>{#each { length: width } as _, c}<th class="ch" class:on={pick?.c === c}>{colName(c)}</th>{/each}</tr>
          </thead>
          <tbody>
            {#each grid.rows.slice(0, SHOW) as row, ri}
              <tr class:hd={header && ri === 0}>
                <td class="rn" class:on={pick?.r === ri}>{ri + 1}</td>
                {#each { length: width } as _, c}<td class:num={row[c]?.n} class:sel={pick?.r === ri && pick?.c === c} onclick={() => (pick = { r: ri, c })}>{row[c]?.v ?? ''}</td>{/each}
              </tr>
            {/each}
          </tbody>
        </table>
        {#if grid.rows.length > SHOW}<div class="more">showing the first {SHOW} rows · the file has all {grid.rows.length.toLocaleString()}</div>{/if}
      {:else}
        <div class="empty">the sheet appears here</div>
      {/if}
    </div>
    {#if grid}<div class="tab"><span><Sheet size={13} />{grid.name}</span></div>{/if}
  </div>
</div>

<style>
  /* a spreadsheet in devbox's own skin: hairline grid, sticky headers, a formula bar for the picked cell */
  .fx { display: flex; align-items: center; height: 34px; border-bottom: 1px solid var(--border); font-size: 12.5px; flex-shrink: 0; }
  .ref { width: 64px; height: 100%; display: grid; place-items: center; border-right: 1px solid var(--border); font-family: var(--mono); font-weight: 600; color: var(--accent); }
  .fxv { flex: 1; padding: 0 12px; font-family: var(--mono); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fxv.dim { color: var(--fg-dim); font-family: var(--sans); }
  .sheet { flex: 1; overflow: auto; background: var(--bg); color: var(--fg); font-size: 12.5px; }
  table { border-collapse: separate; border-spacing: 0; }
  th, td { border-right: 1px solid var(--border); border-bottom: 1px solid var(--border); padding: 0 10px; white-space: pre; min-width: 84px; max-width: 320px; overflow: hidden; text-overflow: ellipsis; height: 28px; }
  td { cursor: cell; }
  td:hover:not(.rn) { background: var(--bg-hover); }
  th { background: var(--bg-panel); color: var(--fg-dim); font-weight: 500; font-size: 11.5px; position: sticky; top: 0; z-index: 2; text-align: center; }
  td.rn, th.rn { background: var(--bg-panel); color: var(--fg-dim); font-size: 11.5px; text-align: center; min-width: 46px; position: sticky; left: 0; z-index: 1; }
  th.rn { z-index: 3; }
  th.on, td.rn.on { background: var(--accent-soft); color: var(--accent); font-weight: 700; }
  tr.hd td:not(.rn) { background: color-mix(in srgb, var(--accent) 7%, var(--bg)); font-weight: 650; position: sticky; top: 29px; z-index: 1; }
  td.num { text-align: right; font-family: var(--mono); font-size: 12px; }
  td.sel { outline: 2px solid var(--accent); outline-offset: -2px; background: var(--accent-soft) !important; }
  .more, .empty { padding: 12px 16px; color: var(--fg-dim); font-size: 12px; }
  .tab { border-top: 1px solid var(--border); padding: 0 8px; height: 34px; display: flex; align-items: center; flex-shrink: 0; }
  .tab span { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 12px; border-radius: var(--radius-sm); background: var(--accent-soft); color: var(--fg); font-size: 12px; font-weight: 600; }
  .tab span :global(svg) { color: var(--green); }
</style>
