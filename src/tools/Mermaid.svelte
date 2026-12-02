<script lang="ts">
  import { cleared } from '../lib/toast.svelte'
  import Copy from '../components/Copy.svelte'
  import { download } from '../lib/logs'
  import { svgToPng, saveBlob } from '../lib/png'
  import { liveTab } from '../lib/livePage'
  import { restored, track } from '../lib/session'
  import Saves from '../components/Saves.svelte'

  const SAMPLES: Record<string, string> = {
    flowchart: 'flowchart TD\n  A[Client] -->|request| B(API gateway)\n  B --> C{Authorised?}\n  C -->|yes| D[Service]\n  C -->|no| E[401]\n  D --> F[(Database)]',
    sequence: 'sequenceDiagram\n  participant U as User\n  participant A as App\n  participant B as Bank\n  U->>A: Pay 10\n  A->>B: Authorise\n  B-->>A: Approved\n  A-->>U: Receipt',
    class: 'classDiagram\n  class Order {\n    +int id\n    +total() float\n  }\n  class Item {\n    +string sku\n  }\n  Order "1" o-- "*" Item',
    state: 'stateDiagram-v2\n  [*] --> Pending\n  Pending --> Authorised: approve\n  Pending --> Declined: reject\n  Authorised --> Captured: capture\n  Captured --> [*]',
    er: 'erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  ORDER ||--|{ LINE_ITEM : contains\n  CUSTOMER {\n    int id PK\n    string email\n  }',
    gantt: 'gantt\n  title Release\n  dateFormat YYYY-MM-DD\n  section Build\n  Design :a1, 2024-01-01, 7d\n  Code   :after a1, 10d\n  section Ship\n  Test   :5d',
  }

  const r = restored<{ code: string; theme: string }>('mermaid')
  let code = $state(r?.code ?? SAMPLES.flowchart)
  let theme = $state(r?.theme ?? 'default')
  let svg = $state('')
  let err = $state('')
  let busy = $state(true)
  let liveLabel = $state('live page')
  let liveOn = $state(false)
  $effect(() => track('mermaid', { code, theme }))

  // the library is big, so it loads on first use; later renders reuse it
  type Mermaid = typeof import('mermaid').default
  let lib: Promise<Mermaid> | undefined
  const load = () => (lib ??= import('mermaid').then((m) => m.default))
  let seq = 0

  $effect(() => {
    const src = code
    const th = theme
    const n = ++seq
    busy = true
    const t = setTimeout(async () => {
      if (!src.trim()) {
        if (n === seq) [svg, err, busy] = ['', '', false]
        return
      }
      const id = 'mm' + n
      try {
        const m = await load()
        // htmlLabels off: labels become real SVG text, which PNG export needs
        m.initialize({ startOnLoad: false, securityLevel: 'strict', theme: th as 'default', flowchart: { htmlLabels: false }, htmlLabels: false } as never)
        await m.parse(src)
        const out = await m.render(id, src)
        if (n === seq) [svg, err] = [out.svg, '']
      } catch (e) {
        if (n === seq) err = (e instanceof Error ? e.message : String(e)).split('\n').slice(0, 6).join('\n')
      } finally {
        document.getElementById('d' + id)?.remove() // mermaid leaves a scratch node behind on errors
        if (n === seq) busy = false
      }
    }, 350)
    return () => clearTimeout(t)
  })

  // PNG needs explicit pixel size; mermaid emits width="100%" with a viewBox
  function sized(s: string) {
    const vb = s.match(/viewBox="[\d.\-]+ [\d.\-]+ ([\d.]+) ([\d.]+)"/)
    return vb ? s.replace(/<svg([^>]*?)\swidth="[^"]*"/, '<svg$1').replace(/<svg /, `<svg width="${vb[1]}" height="${vb[2]}" `) : s
  }
  const savePng = async () => saveBlob(await svgToPng(sized(svg), 2, theme === 'dark' ? '#0e1013' : '#ffffff'), 'diagram.png')

  // ---- the diagram as its own page: a live tab here, or served to the LAN ----
  const pageCss = $derived('body{display:grid;place-items:center;min-height:100vh;background:' + (theme === 'dark' ? '#0e1013' : '#ffffff') + ';}body svg{max-width:96vw;height:auto;}')
  const live = liveTab('devbox_mermaid_live', () => ({ html: sized(svg), css: pageCss, title: 'Diagram · live' }), {
    onClose: () => ((liveLabel = 'live page'), (liveOn = false)),
  })
  function openLive() {
    if (!live.open()) {
      err = 'popup blocked — allow popups for this page, then click again'
      return
    }
    liveLabel = 'live ● synced'
    liveOn = true
  }
  // a new render (or theme switch) refreshes the tab
  $effect(() => {
    void svg
    void pageCss
    if (live.push()) ((liveLabel = 'live ● synced'), (liveOn = true))
  })
</script>

<div class="toolbar">
  <label class="fld" style="flex-direction:row;align-items:center;gap:6px;">
    example
    <select onchange={(e) => { code = SAMPLES[e.currentTarget.value]; e.currentTarget.selectedIndex = 0 }} style="width:auto;">
      <option value="" disabled selected>load…</option>
      {#each Object.keys(SAMPLES) as k}<option>{k}</option>{/each}
    </select>
  </label>
  <label class="fld" style="flex-direction:row;align-items:center;gap:6px;">
    theme
    <select bind:value={theme} style="width:auto;">
      {#each ['default', 'dark', 'forest', 'neutral'] as t}<option>{t}</option>{/each}
    </select>
  </label>
  <Saves tool="mermaid" text={code} suggest={code.split('\n')[0].slice(0, 40)} load={(t) => (code = t)} />
  <button class="btn" onclick={() => (code = cleared(code, (v) => (code = v)))}>clear</button>
  <div style="flex:1"></div>
  <span class="stat">{busy ? 'rendering…' : ''}</span>
  <Copy text={code} label="copy code" cls="btn" />
  <button class="btn" class:ok={liveOn} disabled={!svg} onclick={openLive}>{liveLabel}</button>
  <button class="btn" disabled={!svg} onclick={() => download(svg, 'image/svg+xml', 'diagram.svg')}>save .svg</button>
  <button class="btn primary" disabled={!svg} onclick={savePng}>save .png</button>
</div>

<div class="split">
  <div class="pane">
    <div class="pane-label">mermaid source</div>
    <textarea bind:value={code} spellcheck="false" placeholder="flowchart TD&#10;  A --> B"></textarea>
    <div class="msgline" class:err={!!err}>{err}</div>
  </div>
  <div class="pane">
    <div class="pane-label">preview</div>
    <div class="stage" class:dark={theme === 'dark'}>{#if svg}{@html svg}{/if}</div>
  </div>
</div>

<style>
  .stage { flex: 1; overflow: auto; padding: 16px; background: #fff; display: flex; justify-content: center; align-items: flex-start; }
  .stage.dark { background: #0e1013; }
  .stage :global(svg) { max-width: 100%; height: auto; }
  .msgline { white-space: pre-wrap; }
</style>
