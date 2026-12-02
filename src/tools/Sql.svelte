<script lang="ts">
  import { take } from '../lib/ui.svelte'
  import { cleared } from '../lib/toast.svelte'
  import Copy from '../components/Copy.svelte'
  import { DIALECTS, formatSql, type KeywordCase } from '../lib/sql'
  import { restored, track } from '../lib/session'

  const r = restored<{ input: string; dialect: string; kw: KeywordCase; tab: string }>('sql')
  let input = $state(r?.input ?? '')
  $effect(() => { const t = take('sql'); if (t !== null) input = t })
  let dialect = $state(r?.dialect ?? 'sql')
  let kw = $state<KeywordCase>(r?.kw ?? 'upper')
  let tab = $state(r?.tab ?? '2')
  $effect(() => track('sql', { input, dialect, kw, tab }))

  const res = $derived.by(() => {
    if (!input.trim()) return { out: '', err: '' }
    try {
      return { out: formatSql(input, dialect, kw, tab === 'tab' ? 4 : +tab, tab === 'tab'), err: '' }
    } catch (e) {
      return { out: '', err: e instanceof Error ? e.message : String(e) }
    }
  })
  const sample = () =>
    (input = "select u.id,u.name,count(o.id) as orders from users u left join orders o on o.user_id=u.id where u.created_at>'2024-01-01' and u.status in ('active','trial') group by u.id,u.name having count(o.id)>2 order by orders desc limit 10;")
</script>

<div class="toolbar">
  <label class="fld" style="flex-direction:row;align-items:center;gap:6px;">
    dialect
    <select bind:value={dialect} style="width:auto;">
      {#each DIALECTS as d}<option>{d}</option>{/each}
    </select>
  </label>
  <div class="seg">
    <span class="lbl">keywords</span>
    {#each [['upper', 'UPPER'], ['lower', 'lower'], ['preserve', 'as typed']] as [v, l]}
      <button class:active={kw === v} onclick={() => (kw = v as KeywordCase)}>{l}</button>
    {/each}
  </div>
  <label class="fld" style="flex-direction:row;align-items:center;gap:6px;">
    indent
    <select bind:value={tab} style="width:auto;">
      <option value="2">2 spaces</option>
      <option value="4">4 spaces</option>
      <option value="tab">tab</option>
    </select>
  </label>
  <button class="btn" onclick={sample}>sample</button>
  <button class="btn" onclick={() => (input = cleared(input, (v) => (input = v)))}>clear</button>
  <div style="flex:1"></div>
  <button class="btn" disabled={!res.out} onclick={() => (input = res.out)}>use as input</button>
  <Copy text={res.out} cls="btn primary" />
</div>

<div class="split">
  <div class="pane">
    <div class="pane-label">input</div>
    <textarea bind:value={input} spellcheck="false" placeholder="paste SQL…"></textarea>
    <div class="msgline" class:err={!!res.err}>{res.err}</div>
  </div>
  <div class="pane">
    <div class="pane-label">formatted</div>
    <pre class="out">{res.out}</pre>
  </div>
</div>
