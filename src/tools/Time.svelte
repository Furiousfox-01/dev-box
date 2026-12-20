<script lang="ts">
  import { take } from '../lib/ui.svelte'
  import { cleared } from '../lib/toast.svelte'
  import { copy } from '../lib/clipboard'
  import { epochExact, exactly, fracOf, isoIn, parseTime, relative, weekOf, type Unit } from '../lib/time'
  import { restored, track } from '../lib/session'

  const local = Intl.DateTimeFormat().resolvedOptions().timeZone
  const zones = ['UTC', ...(Intl.supportedValuesOf?.('timeZone') ?? []).filter((z) => z !== 'UTC')]

  const r = restored<{ input: string; zone: string }>('time')
  let input = $state(r?.input ?? '')
  $effect(() => { const t = take('time'); if (t !== null) input = t })
  let zone = $state(r?.zone ?? local)
  let unit: Unit = $state('auto')
  let copiedKey = $state('')
  $effect(() => track('time', { input, zone }))

  const fmt = (ms: number, tz: string) =>
    new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZoneName: 'short' }).format(ms)

  // tick so 'relative' stays true while the tab is open
  let now = $state(Date.now())
  $effect(() => { const t = setInterval(() => (now = Date.now()), 1000); return () => clearInterval(t) })
  const parsed = $derived(parseTime(input, unit))
  const valid = $derived(parsed && !isNaN(new Date(parsed.ms).getTime()))
  const rows = $derived.by(() => {
    if (!parsed || !valid) return []
    const ms = parsed.ms
    const f = fracOf(parsed)
    const w = weekOf(ms, zone)
    return [
      ['epoch seconds', String(Math.floor(ms / 1000))],
      ['epoch millis', String(Math.round(ms))],
      ['epoch micros', epochExact(parsed, 6)],
      ['epoch nanos', epochExact(parsed, 9)],
      ['ISO 8601 (UTC)', new Date(ms).toISOString()],
      [`ISO 8601 (${zone})`, isoIn(ms, zone, f)],
      ...(zone !== local ? [[`ISO 8601 (${local}, local)`, isoIn(ms, local, f)]] : []),
      ['Python / Postgres (UTC)', isoIn(ms, 'UTC', f.padEnd(6, '0').slice(0, 6), ' ')],
      ['HTTP / RFC 2822', new Date(ms).toUTCString()],
      [zone, fmt(ms, zone)],
      ['UTC', fmt(ms, 'UTC')],
      ...(zone !== local ? [[local + ' (local)', fmt(ms, local)]] : []),
      ['relative', `${relative(ms, now)} · ${exactly(ms, now)}`],
      ['weekday', new Intl.DateTimeFormat('en', { weekday: 'long', timeZone: zone }).format(ms)],
      ['ISO week · day of year', `${w.week} · day ${w.day}`],
    ]
  })

  async function copyRow(k: string, v: string) {
    if (await copy(v)) {
      copiedKey = k
      setTimeout(() => (copiedKey = ''), 1200)
    }
  }
</script>

<div class="toolbar">
  <input class="inp" type="text" bind:value={input} spellcheck="false" placeholder="epoch (s / ms / µs / ns) or any date string, e.g. 2026-10-12T09:30:00Z" />
  <button class="btn" onclick={() => (input = String(Date.now()))}>now</button>
  <label class="fld" style="flex-direction:row;align-items:center;gap:6px;" title="how to read a bare number; auto guesses from its size">
    number is
    <select bind:value={unit} style="width:auto;">
      <option value="auto">auto</option>
      <option value="s">seconds</option>
      <option value="ms">milliseconds</option>
    </select>
  </label>
  <label class="fld" style="flex-direction:row;align-items:center;gap:6px;">
    zone
    <select bind:value={zone} style="width:auto;max-width:200px;">
      {#if !zones.includes(zone)}<option value={zone}>{zone}</option>{/if}
      {#each zones as z}<option value={z}>{z}</option>{/each}
    </select>
  </label>
  <button class="btn" onclick={() => (input = cleared(input, (v) => (input = v)))}>clear</button>
</div>

<div class="body">
  {#if !input.trim()}
    <p class="dim">Enter an epoch or a date to see it in every form. Click a value to copy it.</p>
  {:else if !valid}
    <p class="err">Couldn't read that as a time.</p>
  {:else}
    <p class="dim">read as {parsed?.how}</p>
    <table>
      <tbody>
        {#each rows as [k, v]}
          <tr>
            <th>{k}</th>
            <td><button class="val" class:copied={copiedKey === k} onclick={() => copyRow(k, v)} title="copy">{copiedKey === k ? 'copied ✓' : v}</button></td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
</div>

<style>
  .inp { flex: 1; min-width: 260px; padding: 6px 10px; }
  .body { flex: 1; overflow: auto; padding: 16px 20px; }
  .dim { color: var(--fg-dim); margin: 0 0 12px; }
  .err { color: var(--red); }
  /* one card, one row per form: label | value, click a value to copy */
  table { border-collapse: separate; border-spacing: 0; width: min(880px, 100%); background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden; }
  tr + tr th, tr + tr td { border-top: 1px solid var(--border); }
  th { width: 1%; text-align: left; color: var(--fg-dim); font-size: 12px; font-weight: 500; padding: 0 20px 0 16px; white-space: nowrap; }
  td { padding: 0; }
  .val { display: block; width: 100%; min-height: 42px; background: none; border: none; color: var(--fg); font-family: var(--mono); font-size: 14.5px; cursor: pointer; padding: 0 16px; text-align: left; transition: background 0.12s, color 0.12s; }
  .val:hover { background: var(--bg-hover); color: var(--accent); }
  .val.copied { color: var(--green); }
</style>
