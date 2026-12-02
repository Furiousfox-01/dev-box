<script lang="ts">
  import { show } from '../lib/toast.svelte'
  import { markdownToHtml } from '../lib/markdown'
  import { ui } from '../lib/ui.svelte'
  import { resolveTheme, THEME_OPTIONS, mdStyles, standalonePage, type Palette } from '../lib/renderThemes'
  import { download } from '../lib/logs'
  import { restored, track } from '../lib/session'
  import Saves from '../components/Saves.svelte'
  import { codeCopy } from '../lib/codeCopy'

  const r = restored<{ src: string; theme: string; fileName: string }>('viewer')
  let src = $state(r?.src ?? '')
  let theme = $state(r?.theme ?? 'devbox')
  let fileName = $state(r?.fileName ?? '')
  let dragging = $state(false)
  let note = $state('')
  $effect(() => track('viewer', { src, theme, fileName }))

  const htmlOut = $derived(src.trim() ? markdownToHtml(src) : '')
  const pal: Palette = $derived(resolveTheme(theme, ui.theme))
  const title = $derived((src.match(/^#\s+(.+)$/m)?.[1] ?? fileName.replace(/\.[^.]+$/, '')) || 'Document')
  const base = $derived(fileName.replace(/\.[^.]+$/, '') || 'document')

  async function loadFile(f: File) {
    src = await f.text()
    fileName = f.name
  }
  function onPick(ev: Event) {
    const f = (ev.target as HTMLInputElement).files?.[0]
    if (f) loadFile(f)
    ;(ev.target as HTMLInputElement).value = ''
  }
  function onDrop(ev: DragEvent) {
    ev.preventDefault()
    dragging = false
    const f = ev.dataTransfer?.files?.[0]
    if (f) loadFile(f)
  }

  // the rendered document as its own page: a blob: URL in a new tab, styled with the chosen theme
  function openPage() {
    const url = URL.createObjectURL(new Blob([standalonePage(htmlOut, title, pal)], { type: 'text/html' }))
    const w = window.open(url, '_blank')
    note = w ? '' : 'popup blocked — allow popups for this page, then click again'
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
</script>

<div class="toolbar">
  <label class="btn primary" for="vw-file">open .md…</label>
  <input id="vw-file" type="file" accept=".md,.markdown,.mdx,.txt,text/markdown,text/plain" onchange={onPick} style="display:none" />
  <label class="fld" style="flex-direction:row;align-items:center;gap:6px;">
    theme
    <select bind:value={theme} style="width:auto;">
      {#each THEME_OPTIONS as o}<option value={o.value}>{o.label}</option>{/each}
    </select>
  </label>
  <Saves tool="viewer" text={src} suggest={fileName || title} load={(t) => ((src = t), (fileName = ''))} />
  <button class="btn" onclick={() => { const p = [src, fileName]; src = ''; fileName = ''; if (p[0]) show('input cleared', () => ([src, fileName] = p)) }}>clear</button>
  <div style="flex:1"></div>
  <span class="stat">{note || fileName}</span>
  <button class="btn" disabled={!htmlOut} onclick={() => download(standalonePage(htmlOut, title, pal), 'text/html', base + '.html')}>save page</button>
  <button class="btn primary" disabled={!htmlOut} onclick={openPage}>open as page</button>
</div>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="vw"
  style:background={htmlOut ? pal.bg : null}
  class:drag={dragging}
  ondragover={(e) => {
    e.preventDefault()
    dragging = true
  }}
  ondragleave={() => (dragging = false)}
  ondrop={onDrop}
>
  {#if htmlOut}
    <article class="vw-doc" use:codeCopy={htmlOut}>{@html htmlOut}</article>
  {:else}
    <div class="empty">
      <p>Open or drop a Markdown file to read it.</p>
      <p class="dim">or paste Markdown:</p>
      <textarea spellcheck="false" placeholder="paste Markdown here…" onpaste={(e) => { e.preventDefault(); src = e.clipboardData?.getData('text') ?? '' }}></textarea>
    </div>
  {/if}
  {#if dragging}<div class="drop">drop to open</div>{/if}
</div>

<svelte:head>{@html '<style>' + mdStyles('.vw-doc', pal) + '</style>'}</svelte:head>

<style>
  .vw { flex: 1; min-height: 0; overflow: auto; position: relative; background: var(--bg); }
  .vw.drag { outline: 2px dashed var(--accent); outline-offset: -4px; }
  /* one centred reading column: every block (callouts, code, tables) shares its edges */
  .vw-doc { max-width: 860px; margin: 0 auto; padding: 40px 40px 80px; font-size: 15px; }
  .empty { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 100%; padding: 24px; color: var(--fg-bright); }
  .empty p { margin: 4px 0; }
  .dim { color: var(--fg-dim); }
  .empty textarea { width: min(720px, 100%); height: 160px; margin-top: 8px; padding: 10px 12px; resize: vertical; line-height: 1.5; }
  .drop { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--bg) 85%, transparent); color: var(--accent); font-size: 16px; pointer-events: none; }
</style>
