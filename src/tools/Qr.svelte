<script lang="ts">
  import Copy from '../components/Copy.svelte'
  import { download } from '../lib/logs'
  import { qrSvg, readQr, type Ecc } from '../lib/qr'
  import { svgToPng, saveBlob } from '../lib/png'
  import { restored, track } from '../lib/session'
  import { hostUrl, isLoopback, payloadOf } from '../lib/share'

  const r = restored<{ text: string; ecc: Ecc; fg: string; bg: string; host: string; port: string; path: string }>('qr')
  let mode = $state<'make' | 'read'>('make')
  let ecc = $state<Ecc>(r?.ecc ?? 'M')
  let fg = $state(r?.fg ?? '#000000')
  let bg = $state(r?.bg ?? '#ffffff')

  // ---- this machine's address for a phone: file:// has no hostname, so fall back to the IP stamped in at build time
  const here = typeof location === 'undefined' ? ({ hostname: '', port: '' } as Location) : location
  const autoIp = here.hostname && !isLoopback('http://' + here.hostname) ? here.hostname : __BUILD_LAN_IP__
  const init = { host: r?.host || autoIp, port: r?.port ?? (here.port || '5173'), path: r?.path ?? '' }
  let host = $state(init.host)
  let port = $state(init.port)
  let path = $state(init.path)
  // nothing typed yet → open on this machine's address, ready to scan
  let text = $state(r?.text || hostUrl(init.host, init.port, init.path))
  const built = $derived(hostUrl(host, port, path))
  const useAddr = () => (text = built)
  $effect(() => track('qr', { text, ecc, fg, bg, host, port, path }))

  const made = $derived.by(() => {
    // 192.168.1.5:5173 becomes http://… so the phone opens it instead of showing text
    const { data, url } = payloadOf(text)
    if (!data) return { svg: '', err: '', url, data }
    try {
      return { svg: qrSvg(data, ecc, fg, bg), err: '', url, data }
    } catch (e) {
      return { svg: '', err: e instanceof Error ? e.message : String(e), url, data }
    }
  })
  const hint = $derived(
    made.url && isLoopback(made.url)
      ? 'a phone cannot reach this host — use your machine’s LAN IP'
      : !host.trim()
        ? 'your LAN IP: run  ipconfig getifaddr en0  in Terminal (Mac)'
        : '',
  )
  const savePng = async () => saveBlob(await svgToPng(made.svg, 4, bg), 'qr.png')

  // ---- read
  let preview = $state('')
  let decoded = $state<string | null>(null)
  let readErr = $state('')
  let root: HTMLDivElement | undefined = $state()

  async function readBlob(b: Blob) {
    decoded = null
    readErr = ''
    try {
      const bmp = await createImageBitmap(b)
      const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)) // big photos are slow and no more readable
      const c = document.createElement('canvas')
      c.width = Math.round(bmp.width * k)
      c.height = Math.round(bmp.height * k)
      const g = c.getContext('2d', { willReadFrequently: true })!
      g.drawImage(bmp, 0, 0, c.width, c.height)
      URL.revokeObjectURL(preview)
      preview = URL.createObjectURL(b)
      decoded = readQr(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height)
      if (decoded === null) readErr = 'no QR code found in this image'
    } catch {
      readErr = 'could not read that as an image'
    }
  }
  const pick = (e: Event) => {
    const f = (e.target as HTMLInputElement).files?.[0]
    if (f) readBlob(f)
  }
  const drop = (e: DragEvent) => {
    e.preventDefault()
    const f = e.dataTransfer?.files?.[0]
    if (f) readBlob(f)
  }
  const paste = (e: ClipboardEvent) => {
    if (mode !== 'read' || !root?.offsetParent) return // other tools stay hidden but mounted
    const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'))
    if (f) readBlob(f)
  }
</script>

<svelte:window onpaste={paste} />

<div class="toolbar">
  <div class="seg">
    <button class:active={mode === 'make'} onclick={() => (mode = 'make')}>generate</button>
    <button class:active={mode === 'read'} onclick={() => (mode = 'read')}>read from image</button>
  </div>
  {#if mode === 'make'}
    <label class="fld" style="flex-direction:row;align-items:center;gap:6px;">
      error correction
      <select bind:value={ecc} style="width:auto;">
        <option value="L">L · 7%</option>
        <option value="M">M · 15%</option>
        <option value="Q">Q · 25%</option>
        <option value="H">H · 30%</option>
      </select>
    </label>
    <label class="fld" style="flex-direction:row;align-items:center;gap:6px;">dark <input type="color" bind:value={fg} /></label>
    <label class="fld" style="flex-direction:row;align-items:center;gap:6px;">light <input type="color" bind:value={bg} /></label>
    <div style="flex:1"></div>
    <button class="btn" disabled={!made.svg} onclick={() => download(made.svg, 'image/svg+xml', 'qr.svg')}>save .svg</button>
    <button class="btn primary" disabled={!made.svg} onclick={savePng}>save .png</button>
  {/if}
</div>

{#if mode === 'make'}
  <div class="toolbar">
    <span class="stat">this machine</span>
    <input class="h" type="text" bind:value={host} oninput={useAddr} spellcheck="false" placeholder="192.168.1.5" aria-label="host" />
    <span class="stat">:</span>
    <input class="p" type="text" bind:value={port} oninput={useAddr} list="qr-ports" inputmode="numeric" placeholder="port" aria-label="port" />
    <datalist id="qr-ports">
      {#each ['3000', '4200', '5173', '8000', '8080', '8081', '9000'] as p}<option value={p}></option>{/each}
    </datalist>
    <span class="stat">/</span>
    <input class="h" type="text" bind:value={path} oninput={useAddr} spellcheck="false" placeholder="path (optional)" aria-label="path" />
    <button class="btn" disabled={!built} onclick={useAddr}>use</button>
  </div>
  <div class="split">
    <div class="pane">
      <div class="pane-label">text or URL</div>
      <textarea bind:value={text} spellcheck="false" placeholder="https://example.com, 192.168.1.5:5173, Wi-Fi string, plain text…"></textarea>
      <div class="msgline" class:err={!!made.err}>{made.err || hint}</div>
    </div>
    <div class="pane">
      <div class="pane-label">
        scan with your phone <span class="grow"></span>
        {#if made.url}<a class="btn sm" href={made.url} target="_blank" rel="noopener noreferrer">open</a>{/if}
      </div>
      <div class="stage">{#if made.svg}{@html made.svg}{/if}</div>
    </div>
  </div>
{:else}
  <div class="split" bind:this={root}>
    <div class="pane" ondragover={(e) => e.preventDefault()} ondrop={drop} role="region">
      <div class="pane-label">image</div>
      <div class="stage">
        {#if preview}<img src={preview} alt="uploaded" />{:else}<span class="dim">drop an image here, paste one (Ctrl/⌘+V), or choose a file</span>{/if}
      </div>
      <div class="msgline"><input type="file" accept="image/*" onchange={pick} /></div>
    </div>
    <div class="pane">
      <div class="pane-label">decoded <span class="grow"></span>{#if decoded}<Copy text={decoded} />{/if}</div>
      <pre class="out" class:dim={decoded === null}>{decoded ?? readErr}</pre>
      {#if decoded}
        <div class="msgline"><button class="btn sm" onclick={() => { text = decoded ?? ''; mode = 'make' }}>make a QR from this</button></div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .stage { flex: 1; display: flex; align-items: center; justify-content: center; padding: 16px; min-height: 0; overflow: auto; }
  .stage :global(svg), .stage img { max-width: 100%; max-height: 100%; width: min(420px, 100%); height: auto; background: #fff; }
  .dim { color: var(--fg-dim); }
  .grow { flex: 1; }
  .h { width: 150px; }
  .p { width: 72px; }
  input[type='color'] { width: 34px; height: 26px; padding: 0; border: 1px solid var(--border); background: var(--bg); border-radius: 3px; cursor: pointer; }
</style>
