<script lang="ts">
  import { take } from '../lib/ui.svelte'
  import Copy from '../components/Copy.svelte'
  import { parse, next, describe } from '../lib/cron'
  import { restored, track } from '../lib/session'

  const r = restored<{ expr: string; utc: boolean }>('cron')
  let expr = $state(r?.expr ?? '*/15 9-17 * * mon-fri')
  $effect(() => { const t = take('cron'); if (t !== null) expr = t })
  let utc = $state(r?.utc ?? false)
  $effect(() => track('cron', { expr, utc }))

  const PRESETS: [string, string][] = [
    ['every minute', '* * * * *'], ['every 5 min', '*/5 * * * *'], ['hourly', '0 * * * *'], ['daily 09:00', '0 9 * * *'],
    ['weekdays 09:00', '0 9 * * 1-5'], ['weekly Mon', '0 0 * * 1'], ['monthly', '0 0 1 * *'], ['every 30 s', '*/30 * * * * *'],
  ]
  const LABELS = ['minute', 'hour', 'day of month', 'month', 'day of week']

  const res = $derived.by(() => {
    if (!expr.trim()) return null
    try {
      const c = parse(expr)
      const runs = next(c, new Date(), 10, utc)
      return { text: describe(expr), runs, err: '' }
    } catch (e) {
      return { text: '', runs: [], err: e instanceof Error ? e.message : String(e) }
    }
  })
  const fields = $derived(expr.trim().startsWith('@') ? [] : expr.trim().split(/\s+/))
  const names6 = ['second', ...LABELS]
  const labels = $derived(fields.length === 6 ? names6 : LABELS)

  const fmt = (d: Date) =>
    utc ? d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : d.toLocaleString('sv-SE', { weekday: 'short' }).replace(',', '') + ' (local)'
  const rel = (d: Date) => {
    const s = Math.round((d.getTime() - Date.now()) / 1000)
    if (s < 90) return `in ${s}s`
    if (s < 5400) return `in ${Math.round(s / 60)} min`
    if (s < 129600) return `in ${(s / 3600).toFixed(1)} h`
    return `in ${(s / 86400).toFixed(1)} days`
  }
  const when = (d: Date) => (utc ? fmt(d) : d.toLocaleString('sv-SE') + ' ' + d.toLocaleDateString('en', { weekday: 'short' }))
</script>

<div class="toolbar">
  <div class="seg">
    <button class:active={!utc} onclick={() => (utc = false)}>local time</button>
    <button class:active={utc} onclick={() => (utc = true)}>UTC</button>
  </div>
  {#each PRESETS as [l, e]}
    <button class="btn sm" onclick={() => (expr = e)}>{l}</button>
  {/each}
</div>

<div class="wrap">
  <input class="expr" type="text" bind:value={expr} spellcheck="false" placeholder="*/5 * * * *" />
  {#if fields.length}
    <div class="fields">
      {#each fields as f, i}<div class="f"><b>{f}</b><span>{labels[i] ?? '?'}</span></div>{/each}
    </div>
  {/if}
  {#if res?.err}
    <p class="err">{res.err}</p>
  {:else if res}
    <p class="desc">{res.text}</p>
    <div class="pane-label">next 10 runs <span class="grow"></span><Copy text={res.runs.map(when).join('\n')} /></div>
    <div class="runs">
      {#each res.runs as d}<div><span class="t">{when(d)}</span><span class="rel">{rel(d)}</span></div>{/each}
      {#if !res.runs.length}<div class="rel">never (no date matches)</div>{/if}
    </div>
  {/if}
</div>

<style>
  .wrap { flex: 1; overflow: auto; padding: 24px 32px; max-width: 760px; }
  .expr { width: 100%; font-size: 22px; padding: 12px 14px; letter-spacing: 1px; }
  .fields { display: flex; gap: 10px; margin: 10px 2px 0; flex-wrap: wrap; }
  .f { display: flex; flex-direction: column; align-items: center; min-width: 70px; }
  .f b { color: var(--accent); font-size: 15px; }
  .f span { color: var(--fg-dim); font-size: 11.5px; }
  .desc { font-size: 18px; font-weight: 600; color: var(--fg); margin: 22px 0; }
  .err { color: var(--red); margin: 22px 0; }
  .runs { border: 1px solid var(--border); border-radius: 0; }
  .runs > div { display: flex; justify-content: space-between; padding: 6px 12px; border-bottom: 1px solid var(--border); }
  .runs > div:last-child { border-bottom: none; }
  .t { color: var(--fg-bright); }
  .rel { color: var(--fg-dim); }
</style>
