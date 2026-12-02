<script lang="ts">
  import { cleared } from '../lib/toast.svelte'
  import { markdownToHtml } from '../lib/markdown'
  import { codeCopy } from '../lib/codeCopy'
  import { ui } from '../lib/ui.svelte'
  import { resolveTheme, THEME_OPTIONS, mdStyles, standalonePage, type Palette } from '../lib/renderThemes'
  import { copy } from '../lib/clipboard'
  import Saves from '../components/Saves.svelte'
  import { liveTab } from '../lib/livePage'
  import { H } from '../lib/html'

  import { restored, track } from '../lib/session'

  const r = restored<{ src: string; mode: 'preview' | 'html'; theme: string }>('markdown')
  let src = $state(r?.src ?? '')
  let mode: 'preview' | 'html' = $state(r?.mode ?? 'preview')
  let theme = $state(r?.theme ?? 'devbox')
  $effect(() => track('markdown', { src, mode, theme }))
  let copyLabel = $state('copy HTML')
  let liveLabel = $state('live preview')
  let liveOn = $state(false)
  let stat = $state('')

  const htmlOut = $derived(src.trim() ? markdownToHtml(src) : '')
  const pal: Palette = $derived(resolveTheme(theme, ui.theme))
  const previewCss = $derived(mdStyles('.md-preview', pal))
  const docTitle = $derived((src.match(/^#\s+(.+)$/m)?.[1] ?? 'Document').replace(/[<>]/g, ''))

  // ---- live preview: a tab on this machine ----
  const live = liveTab(
    'devbox_md_live',
    () => ({ html: htmlOut, css: mdStyles('body', pal), title: (docTitle || 'Live preview') + ' · live' }),
    {
      baseCss: 'body{max-width:820px;margin:0 auto;padding:32px 34px;min-height:100vh;}',
      onClose: () => ((liveLabel = 'live preview'), (liveOn = false)),
    },
  )

  function openLive() {
    if (!live.open()) {
      stat = 'popup blocked — allow popups for this page, then click again'
      return
    }
    liveLabel = 'live ● synced'
    liveOn = true
  }
  // push whenever rendered content or theme changes
  $effect(() => {
    void htmlOut
    void pal
    if (live.push()) ((liveLabel = 'live ● synced'), (liveOn = true))
  })

  async function doCopy() {
    const ok = await copy(htmlOut)
    copyLabel = ok ? 'copied ✓' : 'failed'
    setTimeout(() => (copyLabel = 'copy HTML'), 1200)
  }
  function download() {
    const blob = new Blob([standalonePage(htmlOut, docTitle, pal)], { type: 'text/html' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'document.html'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const hasOut = $derived(!!htmlOut)
  $effect(() => {
    stat = hasOut ? src.split('\n').length + ' lines · ' + htmlOut.length + ' chars HTML' : ''
  })

  function loadSample() {
    src = [
      '# devbox Markdown',
      '',
      'A **self-contained** renderer — _no libraries_, works offline.',
      '',
      '## Features',
      '',
      '- Headings, `inline code`, **bold**, _italic_, ~~strike~~',
      '- Nested lists:',
      '  - level two',
      '    - level three',
      '- Links like [Tokyo Night](https://github.com/enkia/tokyo-night-vscode-theme)',
      '',
      '> Blockquotes render with a colored bar.',
      '',
      '### A table',
      '',
      '| tool | group | status |',
      '|------|:-----:|-------:|',
      '| Diff Viewer | Data | done |',
      '| Markdown | Data | done |',
      '',
      '### Code',
      '',
      '```js',
      'function tap(sdk){',
      '  return sdk.emv.authorize({ amount: 100 });',
      '}',
      '```',
      '',
      '---',
      '',
      'Built with *Svelte* + *Vite*.',
    ].join('\n')
  }
</script>

<div class="toolbar">
  <div class="seg">
    <button class:active={mode === 'preview'} onclick={() => (mode = 'preview')}>page preview</button>
    <button class:active={mode === 'html'} onclick={() => (mode = 'html')}>HTML source</button>
  </div>
  <label class="fld" style="flex-direction:row;align-items:center;gap:6px;">
    theme
    <select bind:value={theme} title="render theme" style="width:auto;">
      {#each THEME_OPTIONS as o}<option value={o.value}>{o.label}</option>{/each}
    </select>
  </label>
  <Saves tool="markdown" text={src} suggest={docTitle} load={(t) => (src = t)} />
  <button class="btn" onclick={loadSample}>sample</button>
  <button class="btn" onclick={() => (src = cleared(src, (v) => (src = v)))}>clear</button>
  <div style="flex:1"></div>
  <span class="stat">{stat}</span>
  <button class="btn" disabled={!hasOut} onclick={doCopy}>{copyLabel}</button>
  <button class="btn" class:ok={liveOn} disabled={!hasOut} onclick={openLive}>{liveLabel}</button>
  <button class="btn primary" disabled={!hasOut} onclick={download}>download page</button>
</div>

<div class="split">
  <div class="pane">
    <div class="pane-label">markdown</div>
    <textarea bind:value={src} spellcheck="false" placeholder="# Type or paste Markdown…"></textarea>
  </div>
  <div class="pane">
    <div class="pane-label">rendered <span class="grow"></span><span class="stat">{mode === 'preview' ? 'page preview' : 'HTML source'}</span></div>
    {#if mode === 'preview'}
      <div class="md-preview" use:codeCopy={htmlOut}>
        {#if hasOut}{@html htmlOut}{:else}<p style="color:var(--fg-dim)">Nothing to preview yet.</p>{/if}
      </div>
    {:else}
      <pre class="md-src">{htmlOut}</pre>
    {/if}
  </div>
</div>

<!-- theme styles for the in-app preview, scoped to .md-preview -->
<svelte:head>{@html '<style>' + previewCss + '</style>'}</svelte:head>

<style>
  .md-src { flex: 1; overflow: auto; margin: 0; padding: 14px 16px; background: var(--bg); color: var(--green); font-family: var(--mono); font-size: 12.5px; line-height: 1.55; white-space: pre-wrap; word-break: break-word; }
  .md-preview { flex: 1; overflow: auto; padding: 28px 34px; }
</style>
