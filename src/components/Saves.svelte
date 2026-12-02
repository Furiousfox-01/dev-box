<script lang="ts">
  /** Toolbar control for a tool's named inputs: pick one to load, save the current one, delete. */
  import { list, read, write, remove } from '../lib/saves'

  let { tool, text, suggest = '', load }: { tool: string; text: string; suggest?: string; load: (text: string) => void } = $props()

  let rev = $state(0)
  let picked = $state('')
  const names = $derived.by(() => {
    void rev // re-read the store after a save or delete
    return list(tool)
  })
  let msg = $state('')

  function flash(m: string) {
    msg = m
    setTimeout(() => (msg = ''), 1600)
  }
  function doSave() {
    const name = (prompt('Save this input as:', picked || suggest || 'untitled') ?? '').trim()
    if (!name) return
    const err = write(tool, name, text)
    rev++
    if (err) return flash(err)
    picked = name
    flash('saved ✓')
  }
  function doLoad(name: string) {
    picked = name
    const t = name ? read(tool, name) : undefined
    if (t !== undefined) load(t)
  }
  function doDelete() {
    remove(tool, picked)
    rev++
    picked = ''
    flash('deleted')
  }
</script>

<label class="fld" style="flex-direction:row;align-items:center;gap:6px;">
  saved
  <select value={picked} onchange={(e) => doLoad(e.currentTarget.value)} style="width:auto;max-width:170px;" title="load a saved input">
    <option value="">{names.length ? 'load…' : 'none yet'}</option>
    {#each names as n}<option value={n}>{n}</option>{/each}
  </select>
</label>
<button class="btn" disabled={!text.trim()} onclick={doSave}>save</button>
{#if picked}
  <button class="btn" onclick={doDelete}>delete</button>
{/if}
{#if msg}
  <span class="stat">{msg}</span>
{/if}
