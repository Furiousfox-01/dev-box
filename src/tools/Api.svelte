<script lang="ts">
  import { Play, Send } from '@lucide/svelte'
  import { show } from '../lib/toast.svelte'
  import Copy from '../components/Copy.svelte'
  import { colorize } from '../lib/json'
  import { restored, track } from '../lib/session'
  import { METHODS, build, toCurl, parseCurl, extract, runSteps, sendBrowser, sendHelper, newReq, sampleWorkflow, type KV, type Workflow, type Res, type StepLog, type BodyType } from '../lib/api'

  type Tab = 'steps' | 'headers' | 'body' | 'extract' | 'env'
  type RTab = 'body' | 'headers' | 'run'
  const BIG = 200_000 // never persist response bodies larger than this

  const r = restored<{ wfs: Workflow[]; wi: number; si: number; env: KV[]; via: string; tab: Tab; rtab: RTab; res: Res | null; log: StepLog[]; runVars: Record<string, string> }>('api')
  let wfs: Workflow[] = $state(r?.wfs?.length ? r.wfs : [{ name: 'requests', steps: [{ ...newReq('request 1'), url: 'https://httpbin.org/get' }] }, sampleWorkflow()])
  let wi = $state(r?.wi ?? 0)
  let si = $state(r?.si ?? 0)
  let env: KV[] = $state(r?.env ?? [{ on: true, k: 'base', v: 'https://sandbox.example.com' }, { on: true, k: 'api_key', v: 'YOUR_KEY' }, { on: true, k: 'merchant_id', v: 'merchant_001' }])
  let via = $state(r?.via ?? 'browser')
  let tab: Tab = $state(r?.tab ?? 'body')
  let rtab: RTab = $state(r?.rtab ?? 'body')
  let res: Res | null = $state(r?.res ?? null)
  let log: StepLog[] = $state(r?.log ?? [])
  let runVars: Record<string, string> = $state(r?.runVars ?? {})
  let err = $state('')
  let busy = $state(false)
  let curlIn: string | null = $state(null)

  const small = (x: Res | null | undefined) => (x && x.body.length <= BIG ? x : undefined)
  $effect(() => {
    const s = $state.snapshot({ wfs, wi, si, env, via, tab, rtab, runVars })
    track('api', { ...s, res: small($state.snapshot(res)) ?? null, log: $state.snapshot(log).map((l) => ({ ...l, res: small(l.res) })) })
  })

  const wf = $derived(wfs[Math.min(wi, wfs.length - 1)])
  const cur = $derived(wf.steps[Math.min(si, wf.steps.length - 1)])
  const envVars = $derived(Object.fromEntries(env.filter((e) => e.on && e.k.trim()).map((e) => [e.k.trim(), e.v])))
  const vars = $derived({ ...envVars, ...runVars })
  const built = $derived(build(cur, vars))
  const send = () => (via === 'helper' ? sendHelper(8787) : sendBrowser)

  async function sendOne() {
    if (busy) return
    if (!built.url) return (err = 'enter a URL')
    if (built.missing.length) return (err = 'unset: ' + built.missing.map((m) => `{{${m}}}`).join(', ') + '. Add them under env.')
    busy = true
    err = ''
    if (rtab === 'run') rtab = 'body'
    try {
      res = await send()(built)
      try {
        Object.assign(runVars, extract(res, cur.extracts))
      } catch (e) {
        err = 'extract ' + (e as Error).message
      }
    } catch (e) {
      res = null
      err = e instanceof Error ? e.message : String(e)
    }
    busy = false
  }

  async function runAll() {
    if (busy) return
    busy = true
    err = ''
    log = []
    rtab = 'run'
    const out = await runSteps(wf.steps, envVars, send(), (l) => (log = l))
    runVars = Object.assign({}, ...out.log.map((l) => l.extracted))
    const last = out.log[out.log.length - 1]
    res = last?.res ?? null
    busy = false
    show(out.ok ? `workflow passed · ${out.log.length} steps` : `stopped at step ${out.log.length}: ${last?.error}`)
  }

  function importCurl() {
    try {
      const p = parseCurl(curlIn ?? '')
      const prev = $state.snapshot(cur)
      Object.assign(cur, { ...p, name: cur.name, extracts: cur.extracts })
      curlIn = null
      tab = p.body ? 'body' : 'headers'
      show('request filled from cURL', () => Object.assign(cur, prev))
    } catch (e) {
      show('cURL: ' + (e as Error).message)
    }
  }

  // steps & workflows
  const addStep = () => (wf.steps.push(newReq('request ' + (wf.steps.length + 1))), (si = wf.steps.length - 1), (tab = 'body'))
  const dupStep = (i: number) => (wf.steps.splice(i + 1, 0, { ...$state.snapshot(wf.steps[i]), name: wf.steps[i].name + ' copy' }), (si = i + 1))
  const move = (i: number, d: number) => {
    const j = i + d
    if (j < 0 || j >= wf.steps.length) return
    ;[wf.steps[i], wf.steps[j]] = [wf.steps[j], wf.steps[i]]
    si = j
  }
  function delStep(i: number) {
    const s = $state.snapshot(wf.steps[i]), w = wf
    w.steps.splice(i, 1)
    if (!w.steps.length) w.steps.push(newReq('request 1'))
    si = Math.min(si, w.steps.length - 1)
    show(`deleted ${s.name}`, () => w.steps.splice(i, 0, s))
  }
  const newWf = () => (wfs.push({ name: 'workflow ' + (wfs.length + 1), steps: [newReq('request 1')] }), (wi = wfs.length - 1), (si = 0), (tab = 'steps'))
  function delWf() {
    const w = $state.snapshot(wf), i = wi
    wfs.splice(i, 1)
    if (!wfs.length) wfs.push({ name: 'requests', steps: [newReq('request 1')] })
    wi = 0
    si = 0
    show(`deleted ${w.name}`, () => (wfs.splice(i, 0, w), (wi = i)))
  }

  function fmtBody() {
    try {
      cur.body = JSON.stringify(JSON.parse(cur.body), null, 2)
    } catch (e) {
      show('body is not JSON yet ({{vars}} must be inside quotes)')
    }
  }

  const keys = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') (e.preventDefault(), sendOne())
  }

  const pretty = $derived.by(() => {
    if (!res?.body) return ''
    try {
      return colorize(JSON.stringify(JSON.parse(res.body), null, 2))
    } catch {
      return ''
    }
  })
  const size = $derived(res ? new TextEncoder().encode(res.body).length : 0)
  const fmtSize = (n: number) => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB')
  const cls = (s?: number) => (s == null ? '' : s < 300 ? 'ok' : s < 400 ? 'info' : s < 500 ? 'warn' : 'bad')
</script>

<div class="api" onkeydown={keys} role="presentation">
  <div class="toolbar">
    <select bind:value={wi} onchange={() => (si = 0)} aria-label="workflow" class="wfsel">
      {#each wfs as w, i}<option value={i}>{w.name}</option>{/each}
    </select>
    <button class="btn" onclick={newWf}>new workflow</button>
    <button class="btn" disabled={busy} onclick={runAll}><Play size={14} />run workflow</button>
    <select bind:value={via} aria-label="send via" title="send via">
      <option value="browser">send via browser (needs CORS)</option>
      <option value="helper">send via local helper :8787</option>
    </select>
    <div style="flex:1"></div>
    <button class="btn" onclick={() => (curlIn = curlIn === null ? '' : null)}>import cURL</button>
    <Copy text={built.url ? toCurl(built) : ''} cls="btn" label="copy cURL" />
  </div>

  <div class="reqline">
    <select bind:value={cur.method} aria-label="method" class="method">
      {#each METHODS as m}<option>{m}</option>{/each}
    </select>
    <input type="text" bind:value={cur.url} spellcheck="false" placeholder={'{{base}}/path'} aria-label="URL" class="url" />
    <button class="btn primary" disabled={busy} onclick={sendOne} title="send (⌘Enter)"><Send size={14} />{busy ? 'sending…' : 'send'}</button>
  </div>

  {#if curlIn !== null}
    <div class="curl">
      <textarea bind:value={curlIn} spellcheck="false" placeholder="paste a curl command (e.g. from devtools: copy as cURL)"></textarea>
      <div class="curl-acts">
        <button class="btn primary" disabled={!curlIn.trim()} onclick={importCurl}>fill request</button>
        <button class="btn ghost" onclick={() => (curlIn = null)}>cancel</button>
      </div>
    </div>
  {/if}

  <div class="split">
    <div class="pane">
      <div class="pane-label tabs">
        <div class="seg">
          <button class:active={tab === 'steps'} onclick={() => (tab = 'steps')}>steps ({wf.steps.length})</button>
          <button class:active={tab === 'headers'} onclick={() => (tab = 'headers')}>headers ({cur.headers.filter((h) => h.on).length})</button>
          <button class:active={tab === 'body'} onclick={() => (tab = 'body')}>body</button>
          <button class:active={tab === 'extract'} onclick={() => (tab = 'extract')}>extract ({cur.extracts.length})</button>
          <button class:active={tab === 'env'} onclick={() => (tab = 'env')}>env</button>
        </div>
      </div>

      {#if tab === 'steps'}
        <div class="rows">
          <div class="line">
            <input type="text" bind:value={wf.name} aria-label="workflow name" class="grow" />
            <button class="btn sm" onclick={delWf}>delete workflow</button>
          </div>
          {#each wf.steps as s, i (s)}
            <div class="step" class:sel={i === si}>
              <button class="pick" onclick={() => ((si = i), (tab = 'body'))} aria-label="edit {s.name}"><span class="n">{i + 1}</span><span class="m">{s.method}</span></button>
              <input type="text" bind:value={s.name} aria-label="step name" onfocus={() => (si = i)} />
              <button class="btn sm ghost" onclick={() => move(i, -1)} disabled={i === 0} aria-label="move up">↑</button>
              <button class="btn sm ghost" onclick={() => move(i, 1)} disabled={i === wf.steps.length - 1} aria-label="move down">↓</button>
              <button class="btn sm ghost" onclick={() => dupStep(i)} aria-label="duplicate">⧉</button>
              <button class="btn sm ghost" onclick={() => delStep(i)} aria-label="delete">✕</button>
            </div>
          {/each}
          <div class="line"><button class="btn sm" onclick={addStep}>+ add step</button><span class="hint">steps run top to bottom; a step stops the run on a non-2xx status unless it allows it (extract tab)</span></div>
        </div>
      {:else if tab === 'headers'}
        <div class="rows">
          {#each cur.headers as h, i (h)}
            <div class="kv">
              <input type="checkbox" bind:checked={h.on} aria-label="enabled" />
              <input type="text" bind:value={h.k} placeholder="name" spellcheck="false" />
              <input type="text" bind:value={h.v} placeholder="value" spellcheck="false" />
              <button class="btn sm ghost" onclick={() => cur.headers.splice(i, 1)} aria-label="remove">✕</button>
            </div>
          {/each}
          <div class="line"><button class="btn sm" onclick={() => cur.headers.push({ on: true, k: '', v: '' })}>+ add header</button>{#if cur.bodyType !== 'raw' && built.body !== undefined}<span class="hint">Content-Type is added from the body type unless you set one</span>{/if}</div>
        </div>
      {:else if tab === 'body'}
        <div class="sub">
          <div class="seg">
            {#each ['json', 'form', 'raw'] as t}<button class:active={cur.bodyType === t} onclick={() => (cur.bodyType = t as BodyType)}>{t}</button>{/each}
          </div>
          {#if cur.bodyType === 'json'}<button class="btn sm" onclick={fmtBody}>format</button>{/if}
          {#if cur.method === 'GET' || cur.method === 'HEAD'}<span class="hint">{cur.method} sends no body</span>{/if}
        </div>
        <textarea bind:value={cur.body} spellcheck="false" placeholder={cur.bodyType === 'form' ? 'a=1&b={{var}}' : cur.bodyType === 'json' ? '{ "amount": "{{amount}}" }' : 'request body'}></textarea>
      {:else if tab === 'extract'}
        <div class="rows">
          <p class="hint">Save values from this step's response as variables. Later steps use them as <code>{'{{name}}'}</code>.</p>
          {#each cur.extracts as x, i (x)}
            <div class="kv ex">
              <input type="text" bind:value={x.name} placeholder="var name" spellcheck="false" />
              <select bind:value={x.from} aria-label="source"><option value="body">body path</option><option value="header">header</option></select>
              <input type="text" bind:value={x.path} placeholder={x.from === 'body' ? 'data.order_id' : 'x-request-id'} spellcheck="false" />
              <button class="btn sm ghost" onclick={() => cur.extracts.splice(i, 1)} aria-label="remove">✕</button>
            </div>
          {/each}
          <div class="line"><button class="btn sm" onclick={() => cur.extracts.push({ name: '', from: 'body', path: '' })}>+ add extract</button></div>
          <label class="chk"><input type="checkbox" bind:checked={cur.allowFail} /> continue the workflow on a non-2xx status</label>
        </div>
      {:else}
        <div class="rows">
          <p class="hint">Use <code>{'{{name}}'}</code> in the URL, headers and body. <code>{'{{$timestamp}}'}</code> and <code>{'{{$uuid}}'}</code> are generated per send.</p>
          {#each env as e, i (e)}
            <div class="kv">
              <input type="checkbox" bind:checked={e.on} aria-label="enabled" />
              <input type="text" bind:value={e.k} placeholder="name" spellcheck="false" />
              <input type="text" bind:value={e.v} placeholder="value" spellcheck="false" />
              <button class="btn sm ghost" onclick={() => env.splice(i, 1)} aria-label="remove">✕</button>
            </div>
          {/each}
          <div class="line"><button class="btn sm" onclick={() => env.push({ on: true, k: '', v: '' })}>+ add variable</button></div>
          {#if Object.keys(runVars).length}
            <div class="row">
              <div class="head"><span>extracted (override env)</span><span class="grow"></span><button class="btn sm" onclick={() => (runVars = {})}>clear</button></div>
              <pre>{Object.entries(runVars).map(([k, v]) => `${k} = ${v}`).join('\n')}</pre>
            </div>
          {/if}
        </div>
      {/if}
      <div class="msgline" class:err={!!err}>{err || (built.missing.length ? 'unset: ' + built.missing.map((m) => `{{${m}}}`).join(', ') : '')}</div>
    </div>

    <div class="pane">
      <div class="pane-label tabs">
        {#if res}
          <span class="pill {cls(res.status)}">{res.status} {res.statusText}</span>
          <span class="stat"><b>{res.ms}</b> ms · {fmtSize(size)}</span>
        {/if}
        <div class="seg">
          <button class:active={rtab === 'body'} onclick={() => (rtab = 'body')}>body</button>
          <button class:active={rtab === 'headers'} onclick={() => (rtab = 'headers')}>headers</button>
          <button class:active={rtab === 'run'} onclick={() => (rtab = 'run')}>run log</button>
        </div>
        <span class="grow"></span>
        <Copy text={rtab === 'headers' ? Object.entries(res?.headers ?? {}).map(([k, v]) => `${k}: ${v}`).join('\n') : res?.body ?? ''} />
      </div>
      {#if rtab === 'run'}
        <div class="rows">
          {#each log as l, i}
            <button class="row logrow" onclick={() => l.res && ((res = l.res), (rtab = 'body'))} disabled={!l.res}>
              <div class="head">
                <span class="mark {l.error ? 'bad' : 'ok'}">{l.error ? '✗' : '✓'}</span>
                <span>{i + 1}. {l.name}</span>
                <span class="grow"></span>
                {#if l.status != null}<span class="pill {cls(l.status)}">{l.status}</span>{/if}
                {#if l.ms != null}<span class="stat">{l.ms} ms</span>{/if}
              </div>
              <pre><span class="dim">{l.method} {l.url}</span>{#each Object.entries(l.extracted) as [k, v]}{'\n'}{k} = <span class="js">{v}</span>{/each}{#if l.error}{'\n'}<span class="badtxt">{l.error}</span>{/if}</pre>
            </button>
          {:else}
            <p class="hint empty">{busy ? 'running…' : 'Run workflow sends every step in order and logs each one here.'}</p>
          {/each}
        </div>
      {:else if rtab === 'headers'}
        <div class="rows">
          <table class="hdrs"><tbody>{#each Object.entries(res?.headers ?? {}) as [k, v]}<tr><td class="k">{k}</td><td>{v}</td></tr>{/each}</tbody></table>
        </div>
      {:else if pretty}
        <pre class="out">{@html pretty}</pre>
      {:else}
        <pre class="out" class:dim={!res}>{res ? res.body : busy ? 'sending…' : 'Send a request (⌘Enter) to see the response.'}</pre>
      {/if}
    </div>
  </div>
</div>

<style>
  .api { display: contents; }
  .wfsel { max-width: 220px; }
  .reqline { display: flex; gap: 6px; padding: 8px 16px; border-bottom: 1px solid var(--border); align-items: center; }
  .method { font-family: var(--mono); font-weight: 600; width: 104px; flex: none; }
  .url { flex: 1; min-width: 0; }
  .curl { display: flex; flex-direction: column; gap: 6px; padding: 8px 16px; border-bottom: 1px solid var(--border); }
  .curl textarea { height: 96px; padding: 8px 10px; resize: vertical; font-size: 12px; }
  .curl-acts { display: flex; gap: 6px; }
  .tabs { overflow-x: auto; flex-wrap: nowrap; }
  .tabs .seg { flex: none; }
  .sub { display: flex; align-items: center; gap: 8px; padding: 8px 16px 0; }
  .rows { gap: 6px; }
  .line { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .line .grow { flex: 1; min-width: 0; }
  .hint { color: var(--fg-dim); font-size: 12px; margin: 0; }
  .hint code { font-size: 11.5px; color: var(--fg-bright); }
  .empty { padding: 4px; }
  .kv { display: grid; grid-template-columns: auto minmax(0, 2fr) minmax(0, 3fr) auto; gap: 6px; align-items: center; }
  .kv.ex { grid-template-columns: minmax(0, 2fr) auto minmax(0, 3fr) auto; }
  .kv input[type='checkbox'] { accent-color: var(--accent); width: 14px; height: 14px; }
  .kv input[type='text'] { min-width: 0; }
  .step { display: flex; align-items: center; gap: 4px; padding: 4px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-panel); }
  .step.sel { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
  .step input { flex: 1; min-width: 0; }
  .pick { display: flex; align-items: center; gap: 8px; background: none; border: none; color: var(--fg-dim); cursor: pointer; padding: 0 6px; height: 30px; font: 600 11.5px var(--mono); }
  .pick .m { color: var(--accent); width: 52px; text-align: left; }
  .pill { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 999px; font: 600 11.5px var(--mono); white-space: nowrap; color: var(--fg-dim); background: var(--surface-2); }
  .pill.ok { color: var(--green); background: color-mix(in srgb, var(--green) 14%, transparent); }
  .pill.info { color: var(--info); background: color-mix(in srgb, var(--info) 14%, transparent); }
  .pill.warn { color: var(--yellow); background: color-mix(in srgb, var(--yellow) 14%, transparent); }
  .pill.bad { color: var(--red); background: color-mix(in srgb, var(--red) 14%, transparent); }
  .hdrs { width: 100%; border-collapse: collapse; font: 12.5px var(--mono); }
  .hdrs td { padding: 4px 8px; vertical-align: top; word-break: break-all; border-bottom: 1px solid var(--border); }
  .hdrs td.k { color: var(--accent2); width: 35%; }
  .logrow { text-align: left; padding: 0; font: inherit; color: inherit; cursor: pointer; }
  .logrow:disabled { cursor: default; }
  .logrow:not(:disabled):hover { border-color: var(--border-strong); }
  .mark.ok { color: var(--green); }
  .mark.bad, .badtxt { color: var(--red); }
  .dim { color: var(--fg-dim); }
  @media (max-width: 720px) {
    .reqline, .curl { padding: 8px 10px; }
    .method { width: 92px; }
    .wfsel { max-width: 150px; }
  }
</style>
