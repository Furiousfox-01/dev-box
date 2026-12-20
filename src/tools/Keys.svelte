<script lang="ts">
  import Copy from '../components/Copy.svelte'
  import { take } from '../lib/ui.svelte'
  import { cleared } from '../lib/toast.svelte'
  import { GEN, PADS, b64, decrypt, encrypt, encryptJwe, JWE_ENC, hex, isJwe, isJws, openToken, fingerprint, generate, loadKey, outputs, samePair, type Fingerprint, type GenAlg, type Key, type Pad, type Out } from '../lib/keys'

  // deliberately NOT saved by the session feature: these are credentials
  type Info = { key: Key; fp: Fingerprint; outs: Out[] }
  type Res = { ok: true; info: Info } | { ok: false; err: string } | null

  let mode = $state<'inspect' | 'pair' | 'crypt' | 'generate'>('inspect')
  let input = $state('')
  let pa = $state('')
  let pb = $state('')
  let gen = $state<GenAlg>('RSA 2048')
  let busy = $state(false)
  let made = $state<Info | null>(null)
  let genErr = $state('')

  $effect(() => {
    const t = take('keys')
    if (t === null) return
    if (isJwe(t) || isJws(t)) (mode = 'crypt'), (dir = 'decrypt'), (msg = t)
    else (mode = 'inspect'), (input = t)
  })

  const describe = async (key: Key): Promise<Info> => ({ key, fp: await fingerprint(key), outs: await outputs(key) })
  async function inspect(text: string): Promise<Res> {
    if (!text.trim()) return null
    try {
      return { ok: true, info: await describe(await loadKey(text)) }
    } catch (e) {
      return { ok: false, err: e instanceof Error ? e.message : String(e) }
    }
  }

  // one async result per input; a sequence number drops stale answers
  function live(get: () => string) {
    let res = $state<Res>(null)
    let seq = 0
    $effect(() => {
      const n = ++seq
      inspect(get()).then((r) => n === seq && (res = r))
    })
    return { get res() { return res } }
  }
  const one = live(() => input)
  const a = live(() => pa)
  const b = live(() => pb)

  let match = $state<boolean | null>(null)
  $effect(() => {
    const ra = a.res, rb = b.res
    match = null
    if (ra?.ok && rb?.ok) samePair(ra.info.key, rb.info.key).then((m) => ra === a.res && rb === b.res && (match = m))
  })

  async function make() {
    busy = true
    genErr = ''
    try {
      made = await describe(await generate(gen))
    } catch (e) {
      genErr = e instanceof Error ? e.message : String(e)
    } finally {
      busy = false
    }
  }

  // ---- encrypt / decrypt
  let ck = $state('')
  let dir = $state<'encrypt' | 'decrypt'>('encrypt')
  let pad = $state<Pad>('RSA-OAEP SHA-256')
  let fmt = $state<'base64' | 'hex' | 'JWE'>('base64')
  let enc = $state<(typeof JWE_ENC)[number]>('A256GCM')
  let msg = $state('')
  const c = live(() => ck)
  let cOut = $state<{ ok: true; text: string; note: string } | { ok: false; err: string } | null>(null)
  let cseq = 0
  $effect(() => {
    const n = ++cseq, r = c.res, d = dir, p = pad, f = fmt, m = msg, e = enc
    if (!r?.ok || !m) return void (cOut = null)
    ;(async () => {
      if (d === 'encrypt' && f === 'JWE') {
        const t = await encryptJwe(r.info.key, p, new TextEncoder().encode(m), e)
        return { ok: true as const, text: t, note: `JWE · ${p} + ${e}` }
      }
      if (d === 'encrypt') {
        const out = await encrypt(r.info.key, p, new TextEncoder().encode(m))
        return { ok: true as const, text: f === 'hex' ? hex(out) : b64(out), note: `ciphertext · ${f} · ${out.length} bytes` }
      }
      const tok = await openToken(r.info.key, m)
      if (tok) {
        const v = tok.value
        let t = typeof v === 'string' ? v : JSON.stringify(v, null, 2)
        if (typeof v === 'string') try { t = JSON.stringify(JSON.parse(v), null, 2) } catch {}
        return { ok: true as const, text: t, note: tok.steps.join(' → ') }
      }
      const out = await decrypt(r.info.key, p, m)
      const via = ''
      try {
        const t = new TextDecoder('utf-8', { fatal: true }).decode(out)
        let pretty = t
        try { pretty = JSON.stringify(JSON.parse(t), null, 2) } catch {}
        return { ok: true as const, text: pretty, note: `${via}plaintext · UTF-8 · ${out.length} bytes` }
      } catch {
        return { ok: true as const, text: hex(out), note: `${via}plaintext · binary, shown as hex · ${out.length} bytes` }
      }
    })().then(
      (o) => n === cseq && (cOut = o),
      (e) => n === cseq && (cOut = { ok: false, err: e instanceof Error ? e.message : String(e) }),
    )
  })
  // flip direction with the output as the new input: a quick round-trip check
  function flip() {
    if (!cOut?.ok) return
    msg = cOut.text
    dir = dir === 'encrypt' ? 'decrypt' : 'encrypt'
  }

  const summary = (k: Key) => `${k.private ? 'private' : 'public'} · ${k.alg} · ${k.source}`
  const PH = 'paste a private key, public key, certificate or JWK (PEM, base64 DER or JSON)…'
</script>

{#snippet details(i: Info)}
  <div class="rows">
    <div class="kv">
      <span class="tag">type</span><span>{i.key.private ? 'private key (public key derived from it)' : 'public key'}</span>
      <span class="tag">algorithm</span><span>{i.key.alg}</span>
      <span class="tag">read as</span><span>{i.key.source}</span>
      <span class="tag">SHA-256</span><span class="fp">{i.fp.hex}<Copy text={i.fp.hex} /></span>
      <span class="tag">base64</span><span class="fp">{i.fp.b64}<Copy text={i.fp.b64} /></span>
    </div>
    {#each i.outs as o (o.label)}
      <div class="row" class:secret={o.secret}>
        <div class="head"><span>{o.label}</span><span class="grow"></span><Copy text={o.text} /></div>
        <pre>{o.text}</pre>
      </div>
    {/each}
  </div>
{/snippet}

<div class="toolbar">
  <div class="seg">
    <button class:active={mode === 'inspect'} onclick={() => (mode = 'inspect')}>inspect · extract</button>
    <button class:active={mode === 'pair'} onclick={() => (mode = 'pair')}>check pair</button>
    <button class:active={mode === 'crypt'} onclick={() => (mode = 'crypt')}>encrypt · decrypt</button>
    <button class:active={mode === 'generate'} onclick={() => (mode = 'generate')}>generate</button>
  </div>
  {#if mode === 'inspect'}
    <button class="btn" onclick={() => (input = cleared(input, (v) => (input = v)))}>clear</button>
  {:else if mode === 'pair'}
    <button class="btn" onclick={() => { const x = pa, y = pb; pa = pb = ''; cleared(x + y, () => ((pa = x), (pb = y))) }}>clear</button>
  {:else if mode === 'crypt'}
    <div class="seg">
      <button class:active={dir === 'encrypt'} onclick={() => (dir = 'encrypt')}>encrypt</button>
      <button class:active={dir === 'decrypt'} onclick={() => (dir = 'decrypt')}>decrypt</button>
    </div>
    <select bind:value={pad} style="width:auto;" aria-label="padding">{#each PADS as p}<option>{p}</option>{/each}</select>
    {#if dir === 'encrypt'}<select bind:value={fmt} style="width:auto;" aria-label="output format"><option>base64</option><option>hex</option><option>JWE</option></select>
      {#if fmt === 'JWE'}<select bind:value={enc} style="width:auto;" aria-label="JWE content encryption">{#each JWE_ENC as x}<option>{x}</option>{/each}</select>{/if}
    {/if}
  {:else}
    <select bind:value={gen} style="width:auto;" aria-label="algorithm">{#each GEN as g}<option>{g}</option>{/each}</select>
    <button class="btn primary" disabled={busy} onclick={make}>{busy ? 'generating…' : 'generate'}</button>
  {/if}
  <span class="stat">WebCrypto in this tab · keys are never saved or sent</span>
</div>

{#if mode === 'inspect'}
  <div class="split">
    <div class="pane" style="flex: 0 0 40%;">
      <div class="pane-label">key</div>
      <textarea bind:value={input} spellcheck="false" placeholder={PH}></textarea>
      <div class="msgline" class:err={one.res && !one.res.ok}>{one.res ? (one.res.ok ? summary(one.res.info.key) : one.res.err) : ''}</div>
    </div>
    <div class="pane">
      <div class="pane-label">details & formats</div>
      {#if one.res?.ok}{@render details(one.res.info)}{/if}
    </div>
  </div>
{:else if mode === 'pair'}
  {#if match !== null}
    <div class="verdict" class:ok={match} role="status">
      {match ? '✓ match: both share the same public key' : '✗ not a pair: the public keys differ'}
    </div>
  {/if}
  <div class="split">
    {#each [{ l: 'key A (e.g. private key)', r: a, set: (v: string) => (pa = v), v: pa }, { l: 'key B (e.g. public key or certificate)', r: b, set: (v: string) => (pb = v), v: pb }] as p (p.l)}
      <div class="pane">
        <div class="pane-label">{p.l}</div>
        <textarea value={p.v} oninput={(e) => p.set(e.currentTarget.value)} spellcheck="false" placeholder={PH}></textarea>
        <div class="msgline" class:err={p.r.res && !p.r.res.ok}>
          {#if p.r.res?.ok}{summary(p.r.res.info.key)} · <span class="dim">SHA-256 {p.r.res.info.fp.hex.slice(0, 23)}…</span>{:else if p.r.res}{p.r.res.err}{/if}
        </div>
      </div>
    {/each}
  </div>
{:else if mode === 'crypt'}
  <div class="split">
    <div class="pane" style="flex: 0 0 40%;">
      <div class="pane-label">{dir === 'encrypt' ? 'public key (a private key works too)' : 'private key'}</div>
      <textarea bind:value={ck} spellcheck="false" placeholder={PH}></textarea>
      <div class="msgline" class:err={c.res && !c.res.ok}>{c.res ? (c.res.ok ? summary(c.res.info.key) : c.res.err) : ''}</div>
    </div>
    <div class="pane">
      <div class="pane-label">{dir === 'encrypt' ? 'message (UTF-8 text)' : 'ciphertext (base64, hex, JWE or JWS)'}</div>
      <textarea class="half" bind:value={msg} spellcheck="false" placeholder={dir === 'encrypt' ? 'text to encrypt…' : 'ciphertext to decrypt…'}></textarea>
      <div class="pane-label">{cOut?.ok ? cOut.note : 'result'}<span class="grow"></span>
        {#if cOut?.ok}<button class="btn sm" onclick={flip}>{dir === 'encrypt' ? 'decrypt this' : 'encrypt this'}</button><Copy text={cOut.text} />{/if}
      </div>
      <pre class="cout" class:err={cOut && !cOut.ok}>{cOut ? (cOut.ok ? cOut.text : cOut.err) : ''}{#if cOut && !cOut.ok && cOut.err.includes('choose JWE')}<button class="btn sm switch" onclick={() => (fmt = 'JWE')}>switch to JWE</button>{/if}</pre>
      <div class="msgline">RSA only · {dir === 'encrypt' ? (fmt === 'JWE' ? `JWE: ${enc === 'A128GCM' ? 'AES-128' : 'AES-256'}-GCM content, key wrapped with the chosen padding · any size` : 'output differs every run (random padding); that is expected') : (isJwe(msg) || isJws(msg) ? 'token detected · layers are opened in order, padding comes from each JWE header' : 'pick the padding the sender used')}</div>
    </div>
  </div>
{:else}
  <div class="split">
    <div class="pane">
      <div class="pane-label">new key pair</div>
      {#if made}{@render details(made)}{:else}<div class="msgline" class:err={!!genErr}>{genErr || 'pick an algorithm and press generate'}</div>{/if}
    </div>
  </div>
{/if}

<style>
  .kv { display: grid; grid-template-columns: max-content 1fr; background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden; flex: none; }
  .kv > * { padding: 7px 12px; border-top: 1px solid var(--border); font-family: var(--mono); font-size: 12.5px; overflow-wrap: anywhere; }
  .kv > :nth-child(-n + 2) { border-top: none; }
  .tag { color: var(--accent2); background: color-mix(in srgb, var(--fg) 3%, transparent); border-right: 1px solid var(--border); }
  .fp { display: flex; align-items: center; gap: 8px; justify-content: space-between; }
  .secret .head span:first-child { color: var(--yellow); }
  .dim { color: var(--fg-dim); }
  .half { flex: 1 1 0; min-height: 80px; }
  .cout { flex: 1 1 0; min-height: 80px; margin: 0; padding: 12px 14px; overflow: auto; white-space: pre-wrap; word-break: break-all; font-family: var(--mono); font-size: 12.5px; line-height: 1.55; }
  .cout.err { color: var(--red); white-space: pre-wrap; word-break: normal; }
  .switch { display: block; margin-top: 10px; font-family: var(--sans); }
  .verdict { margin: 0 12px 8px; padding: 8px 12px; border-radius: var(--radius-sm); font-weight: 600; font-size: 13px; color: var(--red); background: color-mix(in srgb, var(--red) 10%, transparent); }
  .verdict.ok { color: var(--green); background: color-mix(in srgb, var(--green) 10%, transparent); }
</style>
