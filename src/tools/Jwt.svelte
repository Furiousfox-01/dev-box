<script lang="ts">
  import { take } from '../lib/ui.svelte'
  import { cleared } from '../lib/toast.svelte'
  import { decodeJwt } from '../lib/codec'
  import { colorize } from '../lib/json'
  import { relative } from '../lib/time'

  // deliberately NOT saved by the session feature: tokens are credentials
  let token = $state('')
  $effect(() => { const t = take('jwt'); if (t !== null) token = t })

  const res = $derived.by(() => {
    if (!token.trim()) return null
    try {
      // read the clock per decode: tools stay mounted, so a mount-time `now` would call old tokens valid
      return { ok: true as const, jwt: decodeJwt(token), now: Date.now() }
    } catch (e) {
      return { ok: false as const, err: e instanceof Error ? e.message : String(e) }
    }
  })

  const status = (name: string, at: number, now: number) => {
    const ms = at * 1000
    if (name === 'exp') return ms < now ? 'expired' : 'valid'
    if (name === 'nbf') return ms > now ? 'not yet valid' : 'active'
    return ''
  }
  const pretty = (v: unknown) => colorize(JSON.stringify(v, null, 2))
</script>

<div class="toolbar">
  <button class="btn" onclick={() => (token = cleared(token, (v) => (token = v)))}>clear</button>
  <span class="stat">decoded locally · tokens are never saved or sent anywhere</span>
</div>

<div class="split">
  <div class="pane" style="flex: 0 0 40%;">
    <div class="pane-label">token</div>
    <textarea bind:value={token} spellcheck="false" placeholder="paste a JWT (a leading “Bearer ” is fine)…"></textarea>
    <div class="msgline" class:err={res && !res.ok}>{res && !res.ok ? res.err : ''}</div>
  </div>
  <div class="pane">
    <div class="pane-label">decoded</div>
    <div class="outs">
      {#if res?.ok}
        {@const j = res.jwt}
        <div class="sec">header</div>
        <pre>{@html pretty(j.header)}</pre>
        <div class="sec">payload</div>
        {#if j.payload && typeof j.payload === 'object' && !Array.isArray(j.payload)}
          <div class="kv">
            {#each Object.entries(j.payload) as [k, v]}
              <span class="tag">{k}</span><span class="v">{@html pretty(v)}</span>
            {/each}
          </div>
        {:else}
          <pre>{@html pretty(j.payload)}</pre>
        {/if}
        {#if j.claims.length}
          <div class="sec">time claims</div>
          <table>
            <tbody>
              {#each j.claims as c}
                {@const st = status(c.name, c.at, res.now)}
                <tr class:expired={st === 'expired' || st === 'not yet valid'}>
                  <th>{c.name}</th>
                  <td>{new Date(c.at * 1000).toISOString()}</td>
                  <td class="dim">{relative(c.at * 1000, res.now)}</td>
                  <td class="st {st === 'expired' || st === 'not yet valid' ? 'bad' : 'good'}">{st}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        {/if}
        <div class="sec">signature</div>
        <pre class="sig">{j.signature || '(empty — unsigned token)'}</pre>
        <p class="note">Signature not verified. This tool only decodes; never trust claims without checking the signature against the issuer's key.</p>
      {/if}
    </div>
  </div>
</div>

<style>
  .outs { flex: 1; overflow: auto; padding-bottom: 16px; }
  .sec { padding: 18px 16px 8px; color: var(--fg-dim); font-size: 12px; font-weight: 600; }
  pre { margin: 0; padding: 4px 16px; white-space: pre-wrap; word-break: break-all; line-height: 1.5; font-size: 12.5px; }
  .sig { color: var(--fg-dim); }
  /* wire-message field tags: key in a narrow ruled gutter, value beside it */
  .kv { display: grid; grid-template-columns: max-content 1fr; margin: 0 16px; background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden; }
  .kv > * { padding: 8px 14px; border-top: 1px solid var(--border); font-family: var(--mono); font-size: 12.5px; }
  .kv > :nth-child(-n + 2) { border-top: none; }
  .tag { color: var(--accent2); background: color-mix(in srgb, var(--fg) 3%, transparent); border-right: 1px solid var(--border); }
  .v { white-space: pre-wrap; word-break: break-all; }
  /* time claims: a status dot, green valid / red expired */
  table { border-collapse: separate; border-spacing: 0 6px; margin: 0 16px; }
  th, td { background: var(--bg-panel); padding: 8px 14px; border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); font-family: var(--mono); font-size: 12.5px; }
  td:last-child { border-right: 1px solid var(--border); border-radius: 0 var(--radius) var(--radius) 0; }
  th { text-align: left; color: var(--fg); font-weight: 600; border-left: 1px solid var(--border); border-radius: var(--radius) 0 0 var(--radius); }
  .dim { color: var(--fg-dim); }
  .st { font-weight: 600; font-family: var(--sans); }
  .st::before { content: ''; display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: currentColor; margin-right: 7px; vertical-align: 1px; }
  .good { color: var(--green); }
  .bad { color: var(--red); }
  .note { margin: 16px; padding: 10px 12px; border-radius: var(--radius-sm); background: color-mix(in srgb, var(--yellow) 10%, transparent); color: var(--yellow); font-size: 12px; }
</style>
