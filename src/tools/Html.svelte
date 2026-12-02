<script lang="ts">
  import { highlight } from '../lib/highlight'
  import { show } from '../lib/toast.svelte'
  import { copy } from '../lib/clipboard'
  import { download } from '../lib/logs'
  import { htmlToMarkdown } from '../lib/htmlToMd'
  import { restored, track } from '../lib/session'

  const r = restored<{ html: string; view: 'preview' | 'md' }>('html')
  let html = $state(r?.html ?? '')
  let view: 'preview' | 'md' = $state(r?.view ?? 'preview')
  // safe: nothing loads or runs · styles: remote CSS/images/fonts · full: also scripts, like opening the file
  // (iframe never gets allow-same-origin, so even full-mode scripts cannot reach this app's saved data)
  let mode = $state<'safe' | 'styles' | 'full'>('full')
  let wide = $state(false) // hide the editor so the preview gets the whole window (responsive layouts)
  let note = $state('')
  let fileName = $state('')
  let copyLabel = $state('copy MD')
  $effect(() => track('html', { html, view }))

  const md = $derived(html.trim() ? htmlToMarkdown(html) : '')
  const base = $derived(
    (fileName.replace(/\.[^.]+$/, '') ||
      (html.match(/<title[^>]*>([^<]*)/i)?.[1] ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') ||
      'page').slice(0, 60),
  )

  // Preview is fully sandboxed (no scripts, no same-origin) and, unless allowed, cannot fetch anything.
  const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:">`
  const HEAD = /<head(?=[\s>])[^>]*>/i // not <header>
  const srcdoc = $derived(mode !== 'safe' ? html : HEAD.test(html) ? html.replace(HEAD, (m) => m + CSP) : CSP + html)

  const sandbox = $derived(mode === 'full' ? 'allow-scripts allow-popups allow-modals allow-forms' : '')

  // The page in its own tab at full browser width. A wrapper page holds the same sandboxed iframe,
  // so the pasted page stays isolated from this app exactly like the inline preview.
  function openPage() {
    const wrapper =
      '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + (base || 'preview').replace(/[<>&]/g, '') + '</title>' +
      '<style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%;display:block}</style></head><body>' +
      '<iframe sandbox="' + sandbox + '"></iframe><' + 'script>document.querySelector("iframe").srcdoc=' +
      JSON.stringify(srcdoc).replace(/</g, '\\u003c') + '<' + '/script></body></html>'
    const url = URL.createObjectURL(new Blob([wrapper], { type: 'text/html' }))
    note = window.open(url, '_blank') ? '' : 'popup blocked — allow popups for this page, then click again'
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  async function loadFile(f: File) {
    html = await f.text()
    fileName = f.name
  }
  function onPick(ev: Event) {
    const f = (ev.target as HTMLInputElement).files?.[0]
    if (f) loadFile(f)
    ;(ev.target as HTMLInputElement).value = ''
  }
  async function doCopy() {
    copyLabel = (await copy(md)) ? 'copied ✓' : 'failed'
    setTimeout(() => (copyLabel = 'copy MD'), 1200)
  }
  function sample() {
    fileName = ''
    html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Release notes</title>
<style>body{font-family:system-ui;max-width:640px;margin:2em auto;padding:0 1em}code{background:#eee;padding:0 4px}</style></head>
<body>
<h1>Release notes</h1>
<p>Version <strong>3.4.1</strong> is <em>out</em>. See the <a href="https://example.com/changelog">full changelog</a>.</p>
<h2>Highlights</h2>
<ul>
  <li>Faster <code>apdu</code> select
    <ul><li>~30% lower latency</li></ul></li>
  <li>New integrity check</li>
</ul>
<ol><li>Update the SDK</li><li>Re-run the tests</li></ol>
<blockquote>Upgrade soon: the old API is <del>deprecated</del> removed in 4.0.</blockquote>
<pre><code class="language-js">const sdk = init({ debug: true })
sdk.emv.authorize({ amount: 100 })</code></pre>
<table><thead><tr><th>tool</th><th>status</th></tr></thead>
<tbody><tr><td>Logs</td><td>done</td></tr><tr><td>Diff</td><td>done</td></tr></tbody></table>
<hr>
<script>alert('scripts never run or convert')<\/script>
</body></html>`
  }
</script>

<div class="toolbar">
  <label class="btn primary" for="html-file">open file…</label>
  <input id="html-file" type="file" accept=".html,.htm,text/html" onchange={onPick} style="display:none" />
  <button class="btn" onclick={sample}>sample</button>
  <button class="btn" onclick={() => { const p = [html, fileName]; html = ''; fileName = ''; if (p[0]) show('input cleared', () => ([html, fileName] = p)) }}>clear</button>
  <div class="seg">
    <button class:active={view === 'preview'} onclick={() => (view = 'preview')}>preview</button>
    <button class:active={view === 'md'} onclick={() => (view = 'md')}>markdown</button>
  </div>
  {#if view === 'preview'}
    <label class="fld" style="flex-direction:row;align-items:center;gap:6px;" title="full = scripts run and remote files load, like opening the file directly (needed for Mermaid, charts)">
      load
      <select bind:value={mode} style="width:auto;">
        <option value="safe">safe (inline only)</option>
        <option value="styles">styles & images</option>
        <option value="full">full (scripts)</option>
      </select>
    </label>
  {/if}
  <div style="flex:1"></div>
  <span class="stat">{note}{#if html && !note}{html.length.toLocaleString()} chars HTML{#if md} → {md.length.toLocaleString()} chars MD{/if}{/if}</span>
</div>

<div class="split">
  <div class="pane" class:gone={wide && view === 'preview'}>
    <div class="pane-label">html{fileName ? ' · ' + fileName : ''}<span class="grow"></span><button class="btn sm ghost" disabled={!html} onclick={() => download(html, 'text/html', base + '.html')}>save .html</button></div>
    <textarea bind:value={html} spellcheck="false" placeholder="paste a full HTML page or fragment, or open a .html file…"></textarea>
  </div>
  <div class="pane">
    <div class="pane-label">
      {view === 'preview' ? (mode === 'full' ? 'preview · scripts allowed' : 'preview · scripts off') : 'markdown'}
      <span class="grow"></span>
      {#if view === 'preview'}
        <button class="btn sm" class:ok={wide} onclick={() => (wide = !wide)} title="hide the editor so the page lays out at full width">full width</button>
        <button class="btn sm" disabled={!html.trim()} onclick={openPage} title="open in its own tab at true browser width (same sandbox)">open as page</button>
      {:else}
        <button class="btn sm ghost" disabled={!md} onclick={() => download(md, 'text/markdown', base + '.md')}>save .md</button>
        <button class="btn sm primary" disabled={!md} onclick={doCopy}>{copyLabel}</button>
      {/if}
    </div>
    {#if view === 'preview'}
      {#if html.trim()}
        <iframe title="HTML preview" {sandbox} {srcdoc}></iframe>
      {:else}
        <pre class="out dim">Nothing to preview yet.</pre>
      {/if}
    {:else}
      <pre class="out md"><code>{@html highlight(md, 'markdown')}</code></pre>
    {/if}
  </div>
</div>

<style>
  iframe { flex: 1; border: none; background: #fff; min-height: 0; }
  .gone { display: none; }
  .dim { color: var(--fg-dim); }
  .md { color: var(--fg); }
  .md :global(.hljs-section) { color: var(--accent); font-weight: 700; }
  .md :global(.hljs-bullet), .md :global(.hljs-quote) { color: var(--fg-dim); }
  .md :global(.hljs-strong) { font-weight: 700; color: var(--fg); }
  .md :global(.hljs-emphasis) { font-style: italic; }
  .md :global(.hljs-code) { color: var(--cyan); }
  .md :global(.hljs-link), .md :global(.hljs-string) { color: var(--info); }
  .md :global(.hljs-symbol) { color: var(--accent2); }
</style>
