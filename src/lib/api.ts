/** Pure helpers for the API client: {{var}} templates, cURL parse/emit, extraction and the workflow runner.
 *  Node-testable (scripts/api.check.ts); the only I/O is the two send functions, which take fetch from the global. */
import { getPath } from './logs.ts'
import { uuid4 } from './hash.ts'

export type KV = { on: boolean; k: string; v: string }
export type Extract = { name: string; from: 'body' | 'header'; path: string }
export type BodyType = 'json' | 'form' | 'raw'
export interface Req {
  name: string
  method: string
  url: string
  headers: KV[]
  body: string
  bodyType: BodyType
  extracts: Extract[]
  /** a non-2xx status does not stop the workflow */
  allowFail?: boolean
}
export interface Workflow { name: string; steps: Req[] }
/** what actually goes on the wire, after substitution */
export interface Built { method: string; url: string; headers: Record<string, string>; body?: string; missing: string[] }
export interface Res { status: number; statusText: string; headers: Record<string, string>; body: string; ms: number }
export type Send = (b: Built) => Promise<Res>

export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']
export const newReq = (name = 'request'): Req => ({ name, method: 'GET', url: '', headers: [], body: '', bodyType: 'json', extracts: [] })

const DYN: Record<string, () => string> = { $timestamp: () => String(Date.now()), $uuid: uuid4 }

/** Replace {{ name }} with vars[name] ({{$timestamp}}, {{$uuid}} are generated); unknown names stay as written and are reported. */
export function fill(s: string, vars: Record<string, string>, missing?: Set<string>): string {
  return s.replace(/\{\{\s*(\$?[\w.-]+)\s*\}\}/g, (m, k) => {
    if (k in vars) return vars[k]
    if (DYN[k]) return DYN[k]()
    missing?.add(k)
    return m
  })
}

const CT = { json: 'application/json', form: 'application/x-www-form-urlencoded' }
const noBody = (m: string) => m === 'GET' || m === 'HEAD'

export function build(r: Req, vars: Record<string, string>): Built {
  const miss = new Set<string>()
  const headers: Record<string, string> = {}
  for (const h of r.headers) if (h.on && h.k.trim()) headers[fill(h.k.trim(), vars, miss)] = fill(h.v, vars, miss)
  let body: string | undefined
  if (!noBody(r.method) && r.body.trim()) {
    body = fill(r.body, vars, miss)
    const t = r.bodyType
    if (t !== 'raw' && !Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) headers['Content-Type'] = CT[t]
  }
  return { method: r.method, url: fill(r.url.trim(), vars, miss), headers, body, missing: [...miss] }
}

/* ---------------- cURL ---------------- */

const q = (s: string) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`)

export function toCurl(b: Built): string {
  const m = b.method === (b.body !== undefined ? 'POST' : 'GET') ? '' : ` -X ${b.method}`
  const lines = [`curl${m} ${q(b.url)}`]
  for (const [k, v] of Object.entries(b.headers)) lines.push(`-H ${q(`${k}: ${v}`)}`)
  if (b.body !== undefined) lines.push(`--data-raw ${q(b.body)}`)
  return lines.join(' \\\n  ')
}

/** POSIX-ish shell words: '…', "…" (with \ escapes), $'…', backslash escapes and line continuations. */
export function shellWords(s: string): string[] {
  const out: string[] = []
  let cur = '', inWord = false, i = 0
  const ansi: Record<string, string> = { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"' }
  while (i < s.length) {
    const c = s[i]
    if (c === '\\' && s[i + 1] === '\n') i += 2
    else if (c === '\\' && s[i + 1] === '\r' && s[i + 2] === '\n') i += 3
    else if (/\s/.test(c)) {
      if (inWord) out.push(cur), (cur = ''), (inWord = false)
      i++
    } else if (c === "'") {
      const j = s.indexOf("'", i + 1)
      if (j < 0) throw new Error('unclosed single quote')
      cur += s.slice(i + 1, j), (inWord = true), (i = j + 1)
    } else if (c === '$' && s[i + 1] === "'") {
      i += 2
      while (i < s.length && s[i] !== "'") {
        if (s[i] === '\\') cur += ansi[s[i + 1]] ?? s[i + 1], (i += 2)
        else cur += s[i++]
      }
      if (i >= s.length) throw new Error('unclosed $\' quote')
      inWord = true, i++
    } else if (c === '"') {
      i++
      while (i < s.length && s[i] !== '"') {
        if (s[i] === '\\' && '"\\$`\n'.includes(s[i + 1])) cur += s[i + 1] === '\n' ? '' : s[i + 1], (i += 2)
        else cur += s[i++]
      }
      if (i >= s.length) throw new Error('unclosed double quote')
      inWord = true, i++
    } else if (c === '\\') cur += s[i + 1] ?? '', (inWord = true), (i += 2)
    else cur += c, (inWord = true), i++
  }
  if (inWord) out.push(cur)
  return out
}

// flags whose value we read; anything else listed in SKIP takes a value we ignore; the rest are switches
const SKIP = new Set(['-o', '--output', '-m', '--max-time', '--connect-timeout', '-w', '--write-out', '-x', '--proxy', '--retry', '-E', '--cert', '--key', '--cacert', '-c', '--cookie-jar', '-T', '--upload-file', '-F', '--form', '-r', '--range', '-K', '--config', '--resolve', '--limit-rate'])
const DATA = new Set(['-d', '--data', '--data-raw', '--data-binary', '--data-ascii', '--data-urlencode', '--json'])

/** Parse a `curl …` command (as copied from browser devtools or docs) into a request. */
export function parseCurl(cmd: string): Req {
  const w = shellWords(cmd.trim())
  if (w[0] !== 'curl') throw new Error('not a curl command')
  const r = newReq('imported')
  let method = '', get = false, json = false
  const data: string[] = []
  const hdr = (k: string, v: string) => r.headers.push({ on: true, k, v })
  for (let i = 1; i < w.length; i++) {
    let a = w[i], v: string | undefined
    const takes = (...names: string[]) => {
      for (const n of names) {
        if (a === n) return (v = w[++i]), true
        if (n.startsWith('--') && a.startsWith(n + '=')) return (v = a.slice(n.length + 1)), true
        if (!n.startsWith('--') && a.startsWith(n) && a.length > 2) return (v = a.slice(2)), true
      }
      return false
    }
    if (takes('-X', '--request')) method = v!.toUpperCase()
    else if (takes('-H', '--header')) {
      const c = v!.indexOf(':')
      if (c > 0) hdr(v!.slice(0, c).trim(), v!.slice(c + 1).trim())
    } else if (takes(...DATA)) {
      if (a.startsWith('--json')) json = true
      data.push(a.startsWith('--data-urlencode') && !v!.includes('=') ? encodeURIComponent(v!) : v!)
    } else if (takes('-u', '--user')) hdr('Authorization', 'Basic ' + btoa(v!))
    else if (takes('-b', '--cookie')) hdr('Cookie', v!)
    else if (takes('-A', '--user-agent')) hdr('User-Agent', v!)
    else if (takes('-e', '--referer')) hdr('Referer', v!)
    else if (takes('--url')) r.url = v!
    else if (a === '-G' || a === '--get') get = true
    else if (a === '-I' || a === '--head') method = 'HEAD'
    else if (SKIP.has(a)) i++
    else if (!a.startsWith('-') && !r.url) r.url = a
  }
  let body = data.join('&')
  if (get && body) (r.url += (r.url.includes('?') ? '&' : '?') + body), (body = '')
  r.method = method || (body ? 'POST' : 'GET')
  if (json) {
    if (!r.headers.some((h) => /^content-type$/i.test(h.k))) hdr('Content-Type', 'application/json')
    if (!r.headers.some((h) => /^accept$/i.test(h.k))) hdr('Accept', 'application/json')
  }
  const ct = r.headers.find((h) => /^content-type$/i.test(h.k))?.v ?? ''
  r.bodyType = /json/i.test(ct) || (!ct && /^\s*[[{]/.test(body)) ? 'json' : /urlencoded/i.test(ct) || (!ct && body) ? 'form' : 'raw'
  // the Content-Type the body type implies is added on send; drop the duplicate so the list stays short
  if (r.bodyType !== 'raw') r.headers = r.headers.filter((h) => !(/^content-type$/i.test(h.k) && h.v === CT[r.bodyType as 'json' | 'form']))
  r.body = body
  return r
}

/* ---------------- extraction + workflow runner ---------------- */

export function header(res: Res, name: string): string | undefined {
  const n = name.toLowerCase()
  for (const [k, v] of Object.entries(res.headers)) if (k.toLowerCase() === n) return v
}

/** Pull each extract out of the response. Throws on the first one that is not there. */
export function extract(res: Res, ex: Extract[]): Record<string, string> {
  const out: Record<string, string> = {}
  let parsed: unknown, tried = false
  for (const e of ex) {
    if (!e.name.trim() || !e.path.trim()) continue
    let v: unknown
    if (e.from === 'header') v = header(res, e.path.trim())
    else {
      if (!tried) {
        tried = true
        try { parsed = JSON.parse(res.body) } catch { parsed = undefined }
      }
      v = getPath(parsed, e.path.trim().replace(/^\$?\./, ''))
    }
    if (v === undefined || v === null) throw new Error(`${e.name}: ${e.from === 'header' ? 'header' : 'path'} "${e.path}" not found`)
    out[e.name.trim()] = typeof v === 'string' ? v : JSON.stringify(v)
  }
  return out
}

export const okStatus = (s: number) => s >= 200 && s < 300

export interface StepLog { name: string; method: string; url: string; status?: number; ms?: number; extracted: Record<string, string>; error?: string; res?: Res }

/** Run steps in order. Each step sees env + everything extracted so far. Stops at the first failure. */
export async function runSteps(steps: Req[], env: Record<string, string>, send: Send, onStep?: (log: StepLog[]) => void) {
  const vars = { ...env }
  const log: StepLog[] = []
  for (const s of steps) {
    const b = build(s, vars)
    const l: StepLog = { name: s.name, method: b.method, url: b.url, extracted: {} }
    log.push(l)
    try {
      if (b.missing.length) throw new Error('unset: ' + b.missing.map((m) => `{{${m}}}`).join(', '))
      const res = await send(b)
      Object.assign(l, { res, status: res.status, ms: res.ms })
      if (!okStatus(res.status) && !s.allowFail) throw new Error(`HTTP ${res.status} ${res.statusText}`.trim())
      l.extracted = extract(res, s.extracts)
      Object.assign(vars, l.extracted)
    } catch (e) {
      l.error = e instanceof Error ? e.message : String(e)
    }
    onStep?.([...log])
    if (l.error) break
  }
  return { log, vars, ok: log.length === steps.length && !log.some((l) => l.error) }
}

/* ---------------- sending ---------------- */

export const HELPER_CMD = 'node scripts/proxy.mjs'

export const sendBrowser: Send = async (b) => {
  const t = performance.now()
  let r: Response
  try {
    r = await fetch(b.url, { method: b.method, headers: b.headers, body: b.body })
  } catch (e) {
    if (e instanceof TypeError)
      throw new Error(`the browser blocked or could not reach ${b.url} (usually CORS, or the host is down). Run the local helper with \`${HELPER_CMD}\` and set send via to "local helper :8787".`)
    throw e
  }
  const body = await r.text()
  return { status: r.status, statusText: r.statusText, headers: Object.fromEntries(r.headers), body, ms: Math.round(performance.now() - t) }
}

export const sendHelper = (port = 8787): Send => async (b) => {
  let r: Response
  try {
    r = await fetch(`http://127.0.0.1:${port}/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })
  } catch {
    throw new Error(`local helper not running on :${port}. Start it with \`${HELPER_CMD}\`.`)
  }
  const j = await r.json()
  if (j.error) throw new Error(j.error)
  return j as Res
}

/** A payments-shaped sample: create an order, then read its status using the id the first step extracted. */
export function sampleWorkflow(): Workflow {
  const auth: KV = { on: true, k: 'Authorization', v: 'Bearer {{api_key}}' }
  return {
    name: 'payment flow (sample)',
    steps: [
      {
        name: 'create order',
        method: 'POST',
        url: '{{base}}/orders',
        headers: [auth, { on: true, k: 'x-merchant-id', v: '{{merchant_id}}' }],
        bodyType: 'json',
        body: '{\n  "order_id": "ord_{{$timestamp}}",\n  "amount": "100.00",\n  "currency": "INR",\n  "customer_id": "cust_001"\n}',
        extracts: [{ name: 'order_id', from: 'body', path: 'order_id' }],
      },
      {
        name: 'get order status',
        method: 'GET',
        url: '{{base}}/orders/{{order_id}}',
        headers: [{ ...auth }],
        bodyType: 'json',
        body: '',
        extracts: [{ name: 'status', from: 'body', path: 'status' }],
      },
    ],
  }
}
