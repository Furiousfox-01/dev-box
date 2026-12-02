<script lang="ts">
  import Sidebar from './components/Sidebar.svelte'
  import Palette from './components/Palette.svelte'
  import { tools } from './lib/tools'
  import { meta, restore, reset, onDropped, onSaved } from './lib/session'
  import { toast, show } from './lib/toast.svelte'
  import { Maximize2, Minimize2, Sun, Moon, Undo2, Rows2, Columns2 } from '@lucide/svelte'
  import { wire, listen } from './lib/splitter'
  import { ui, send } from './lib/ui.svelte'
  import { sniff } from './lib/sniff'

  const ago = (t: number) => {
    const m = Math.round((Date.now() - t) / 60000)
    return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'
  }

  // restore before any tool mounts; "start fresh" is one click in the toast
  const saved = meta()
  restore()
  if (saved)
    show(`restored ${saved.names.join(' · ')} from ${ago(saved.at)}`, () => { reset(); location.reload() }, 8000, 'start fresh')

  let dropped: string[] = $state([])
  onDropped((d) => (dropped = d))
  let savedAt = $state(0)
  let now = $state(Date.now())
  onSaved((t) => (savedAt = t))
  $effect(() => {
    const t = setInterval(() => (now = Date.now()), 5000)
    return () => clearInterval(t)
  })
  const sinceSave = $derived(!savedAt ? 'autosave on' : now - savedAt < 10000 ? 'autosaved just now' : 'autosaved ' + ago(savedAt))

  const LAST = 'devbox.last'
  const valid = (id: string | null) => (id && tools.some((t) => t.id === id && !t.soon) ? id : null)
  const fromHash = () => valid(location.hash.slice(1))
  let lastSaved: string | null = null
  try { lastSaved = localStorage.getItem(LAST) } catch {}
  const first = fromHash() ?? valid(lastSaved) ?? tools[0].id

  let current = $state(first)
  // lazy + persistent: a tool mounts on first activation and stays mounted
  let activated = $state(new Set<string>([first]))
  const cur = $derived(tools.find((t) => t.id === current)!)

  function activate(id: string) {
    current = id
    if (!activated.has(id)) activated = new Set(activated).add(id)
    try { localStorage.setItem(LAST, id) } catch {}
  }
  // the hash is the router: sidebar links, Back/Forward and ⌘K all go through it
  function go(id: string) {
    finding = false
    if (location.hash.slice(1) === id) activate(id)
    else location.hash = id
  }
  if (location.hash.slice(1) !== first) history.replaceState(null, '', '#' + first)
  $effect(() => {
    const on = () => { const id = fromHash(); if (id) activate(id) }
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  })

  let finding = $state(false)
  let bare = $state(false) // whole-tool full view: sidebar, header and footer hidden

  const pref = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
  const keep = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch {} }
  let rail = $state(pref('devbox.rail') === '1')
  let theme = $state(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')
  $effect(() => keep('devbox.rail', rail ? '1' : '0'))
  $effect(() => {
    document.documentElement.dataset.theme = theme
    ui.theme = theme as 'dark' | 'light'
    keep('devbox.theme', theme)
  })
  // panes side by side (default) or stacked: one switch for every tool
  let stacked = $state(pref('devbox.stacked') === '1')
  $effect(() => {
    document.body.classList.toggle('stacked', stacked)
    keep('devbox.stacked', stacked ? '1' : '0')
  })

  // drop a text file on any input box to load it
  function dropFile(e: DragEvent) {
    const ta = (e.target as HTMLElement).closest?.('textarea')
    const f = e.dataTransfer?.files?.[0]
    if (e.defaultPrevented || !ta || !f || ta.readOnly) return
    e.preventDefault()
    f.text().then((t) => {
      ta.value = t
      ta.dispatchEvent(new Event('input', { bubbles: true }))
      show(`loaded ${f.name}`)
    })
  }
  function dragOver(e: DragEvent) {
    if ((e.target as HTMLElement).closest?.('textarea') && e.dataTransfer?.types.includes('Files')) e.preventDefault()
  }

  // lucide maximize-2 / minimize-2, drawn into the injected pane buttons
  const ICON = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
  const MAX = ICON('<path d="M15 3h6v6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/><path d="M9 21H3v-6"/>')
  const MIN = ICON('<path d="m14 10 7-7"/><path d="M20 10h-6V4"/><path d="m3 21 7-7"/><path d="M4 14h6v6"/>')

  // ponytail: ⤢ is injected into every .pane-label from here instead of edited into 21 tools;
  // a tool that wants its own placement can render <button class="max-btn"> itself.
  let panels: HTMLElement
  $effect(() => {
    const add = () => {
      for (const l of panels.querySelectorAll<HTMLElement>('.pane-label')) {
        if (l.querySelector('.max-btn')) continue
        const b = document.createElement('button')
        b.className = 'max-btn'
        b.innerHTML = MAX
        b.title = 'full view (Esc to exit)'
        b.setAttribute('aria-label', 'full view')
        l.append(b)
      }
    }
    add()
    wire(panels)
    const stop = listen(panels)
    const mo = new MutationObserver(() => (add(), wire(panels)))
    mo.observe(panels, { childList: true, subtree: true })
    const click = (e: MouseEvent) => {
      const b = (e.target as HTMLElement).closest('.max-btn')
      if (!b || !panels.contains(b)) return
      const pane = b.closest('.pane-label')?.parentElement
      if (!pane) return
      const on = pane.classList.toggle('maxed')
      b.innerHTML = on ? MIN : MAX
      b.setAttribute('aria-label', on ? 'exit full view' : 'full view')
    }
    panels.addEventListener('click', click)
    return () => { mo.disconnect(); stop(); panels.removeEventListener('click', click) }
  })

  function exitMax() {
    const m = panels.querySelector('.maxed')
    if (!m) return false
    m.classList.remove('maxed')
    const b = m.querySelector('.max-btn')
    if (b) { b.innerHTML = MAX; b.setAttribute('aria-label', 'full view') }
    return true
  }

  const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
  function keys(e: KeyboardEvent) {
    const mod = e.metaKey || e.ctrlKey
    if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); finding = !finding }
    else if (e.key === '/' && !typing(e.target) && !finding) { e.preventDefault(); finding = true }
    else if (mod && e.key === '\\') { e.preventDefault(); bare = !bare }
    else if (e.key === 'Escape' && !finding) { if (!exitMax() && bare) bare = false }
  }

  // paste anywhere outside an input: sniff the text and open the tool it belongs to
  function pasted(e: ClipboardEvent) {
    if (finding || typing(e.target)) return
    const text = e.clipboardData?.getData('text/plain') ?? ''
    const hit = sniff(text)
    if (!hit) return
    e.preventDefault()
    const prev = current
    const name = tools.find((t) => t.id === hit.tool)?.name ?? hit.tool
    send(hit.tool, text)
    show(`pasted ${hit.label} → opened ${name}`, prev === hit.tool ? null : () => (location.hash = prev), 6000, 'back')
  }
</script>

<svelte:window onkeydown={keys} onpaste={pasted} />

{#if !bare}<Sidebar {tools} {current} bind:rail onfind={() => (finding = true)} />{/if}

<div class="content">
  {#if !bare}
    {@const Icon = cur.icon}
    <div class="tool-head">
      <span class="tool-ico"><Icon size={16} strokeWidth={1.75} /></span>
      <h1>{cur.name}</h1>
      <span class="desc">{cur.desc}</span>
      <div class="head-acts">
        <button class="icon-btn" onclick={() => (stacked = !stacked)} aria-label={stacked ? 'panes side by side' : 'stack panes'} title={stacked ? 'panes side by side' : 'stack panes (input above output)'}>
          {#if stacked}<Columns2 size={16} />{:else}<Rows2 size={16} />{/if}
        </button>
        <button class="icon-btn" onclick={() => (theme = theme === 'dark' ? 'light' : 'dark')} aria-label="switch to {theme === 'dark' ? 'light' : 'dark'} theme" title="switch to {theme === 'dark' ? 'light' : 'dark'} theme">
          {#if theme === 'dark'}<Sun size={16} />{:else}<Moon size={16} />{/if}
        </button>
        <button class="icon-btn" onclick={() => (bare = true)} aria-label="full view" title="full view: hide sidebar and header (⌘\)"><Maximize2 size={16} /></button>
      </div>
    </div>
  {:else}
    <button class="icon-btn exit-bare" onclick={() => (bare = false)} aria-label="exit full view" title="exit full view (Esc)"><Minimize2 size={16} /></button>
  {/if}
  <div class="panels" bind:this={panels} ondrop={dropFile} ondragover={dragOver} role="presentation">
    {#each tools as t (t.id)}
      {#if activated.has(t.id) && t.component}
        {@const Cmp = t.component}
        <section class="tool-panel" data-tool={t.id} style:display={current === t.id ? 'flex' : 'none'}>
          <Cmp />
        </section>
      {/if}
    {/each}
  </div>
  {#if !bare}
    <footer>
      <span><span class="dot" aria-hidden="true"></span>{sinceSave}</span>
      <span class="hint">paste anywhere to open the right tool</span>
      {#if dropped.length}<span class="warn">not saved (too large): {dropped.join(', ')}</span>{/if}
    </footer>
  {/if}
</div>

{#if finding}
  <Palette {tools} onpick={go} onclose={() => (finding = false)} />
{/if}

{#key toast.n}
  {#if toast.msg}
    <div class="toast" role="status">
      <span>{toast.msg}</span>
      {#if toast.undo}
        <button class="btn sm" onclick={() => { const u = toast.undo; toast.msg = ''; u?.() }}>{#if toast.label === 'undo'}<Undo2 size={13} />{/if}{toast.label}</button>
      {/if}
    </div>
  {/if}
{/key}

<style>
  .content { flex: 1; display: flex; flex-direction: column; overflow: hidden; min-width: 0; position: relative; background: var(--bg); }
  .tool-head {
    padding: 0 12px 0 20px;
    min-height: 52px;
    border-bottom: 1px solid var(--border);
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;
  }
  .tool-ico { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 7px; background: var(--accent-soft); color: var(--accent); flex-shrink: 0; }
  .tool-head h1 { margin: 0; font-size: 15px; color: var(--fg); font-weight: 650; letter-spacing: -0.2px; white-space: nowrap; }
  .desc { color: var(--fg-dim); font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .desc::before { content: ''; display: inline-block; width: 1px; height: 14px; background: var(--border-strong); margin: 0 10px 0 2px; vertical-align: -2px; }
  .head-acts { margin-left: auto; display: flex; gap: 2px; flex-shrink: 0; }
  .icon-btn { display: grid; place-items: center; width: 32px; height: 32px; border: none; border-radius: var(--radius-sm); background: none; color: var(--fg-dim); cursor: pointer; transition: background 0.12s, color 0.12s; }
  .icon-btn:hover { background: var(--bg-hover); color: var(--fg); }
  .exit-bare { position: absolute; right: 10px; bottom: 10px; z-index: 30; background: var(--bg-panel); border: 1px solid var(--border); box-shadow: var(--shadow); }
  .panels { flex: 1; position: relative; overflow: hidden; min-height: 0; }
  .tool-panel { position: absolute; inset: 0; flex-direction: column; overflow: hidden; }
  .warn { color: var(--yellow); }
  .hint { margin-left: auto; opacity: 0.75; }
  .dot { display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: var(--green); margin-right: 8px; vertical-align: middle; }
  footer {
    padding: 0 16px;
    height: 28px;
    border-top: 1px solid var(--border);
    color: var(--fg-dim);
    font-size: 11.5px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-shrink: 0;
  }
  .toast {
    position: fixed;
    left: 50%;
    bottom: 44px;
    transform: translateX(-50%);
    z-index: 70;
    display: flex;
    align-items: center;
    gap: 12px;
    max-width: min(640px, 92vw);
    padding: 6px 6px 6px 14px;
    background: var(--bg-panel);
    border: 1px solid var(--border-strong);
    border-radius: 10px;
    box-shadow: var(--shadow);
    color: var(--fg);
    font-size: 12.5px;
    animation: rise 0.18s ease-out;
  }
  @keyframes rise { from { opacity: 0; transform: translate(-50%, 6px); } }
  .toast span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  @media (max-width: 720px) {
    footer, .tool-head { display: none; }
    .toast { bottom: 12px; }
  }
</style>
