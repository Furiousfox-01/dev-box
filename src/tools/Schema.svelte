<script lang="ts">
  import { cleared } from '../lib/toast.svelte'
  import Copy from '../components/Copy.svelte'
  import { download } from '../lib/logs'
  import { toJsonSchema, toTypeScript, toSql } from '../lib/schema'
  import { restored, track } from '../lib/session'

  type Kind = 'json-schema' | 'typescript' | 'sql'
  const r = restored<{ input: string; kind: Kind; name: string }>('schema')
  let input = $state(r?.input ?? '')
  let kind = $state<Kind>(r?.kind ?? 'json-schema')
  let name = $state(r?.name ?? 'Root')
  $effect(() => track('schema', { input, kind, name }))

  const EXT: Record<Kind, [string, string]> = { 'json-schema': ['schema.json', 'application/json'], typescript: ['types.ts', 'text/plain'], sql: ['table.sql', 'text/plain'] }

  const res = $derived.by(() => {
    if (!input.trim()) return { out: '', err: '' }
    let v: unknown
    try {
      v = JSON.parse(input)
    } catch (e) {
      return { out: '', err: 'input is not valid JSON: ' + (e instanceof Error ? e.message : e) }
    }
    const n = name.trim() || 'Root'
    return { out: kind === 'json-schema' ? toJsonSchema(v, n) : kind === 'typescript' ? toTypeScript(v, n) : toSql(v, n.toLowerCase()), err: '' }
  })
  const sample = () =>
    (input = JSON.stringify([
      { id: 1, email: 'a@example.com', created: '2024-03-01T10:00:00Z', active: true, score: 4.5, address: { city: 'Pune', zip: '411001' }, tags: ['x', 'y'] },
      { id: 2, email: 'b@example.com', created: '2024-03-02T11:30:00Z', active: false, score: 3, address: { city: 'Delhi' }, tags: [], note: null },
    ], null, 2))
</script>

<div class="toolbar">
  <div class="seg">
    <span class="lbl">generate</span>
    {#each [['json-schema', 'JSON Schema'], ['typescript', 'TypeScript'], ['sql', 'SQL table']] as [v, l]}
      <button class:active={kind === v} onclick={() => (kind = v as Kind)}>{l}</button>
    {/each}
  </div>
  <label class="fld" style="flex-direction:row;align-items:center;gap:6px;">
    name
    <input type="text" bind:value={name} spellcheck="false" style="width:120px;padding:6px 10px;" />
  </label>
  <button class="btn" onclick={sample}>sample</button>
  <button class="btn" onclick={() => (input = cleared(input, (v) => (input = v)))}>clear</button>
  <div style="flex:1"></div>
  <span class="stat">samples merge: keys missing in some rows become optional</span>
  <button class="btn" disabled={!res.out} onclick={() => download(res.out, EXT[kind][1], EXT[kind][0])}>save</button>
  <Copy text={res.out} cls="btn primary" />
</div>

<div class="split">
  <div class="pane">
    <div class="pane-label">sample JSON (an object, or a list of objects)</div>
    <textarea bind:value={input} spellcheck="false" placeholder="paste example JSON…"></textarea>
    <div class="msgline" class:err={!!res.err}>{res.err}</div>
  </div>
  <div class="pane">
    <div class="pane-label">{kind}</div>
    <pre class="out">{res.out}</pre>
  </div>
</div>
