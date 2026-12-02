/** Pure log-parsing / filtering / export helpers for the Log Viewer. */
import { parseTime } from './time.ts'

export type Level = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal' | 'other'
export const LEVELS: Level[] = ['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'other']

export interface Entry {
  /** 0-based position in the source */
  idx: number
  /** parsed JSON value, or null when the line was not JSON */
  data: unknown
  /** original text of the entry */
  raw: string
  level: Level
  time: string
  msg: string
  /** lowercase searchable text */
  hay: string
}

const LEVEL_KEYS = ['level', 'lvl', 'severity', 'loglevel', 'log_level', 'levelname', 'log.level']
const TIME_KEYS = ['time', 'timestamp', 'ts', '@timestamp', 'datetime', 'date', 't', 'log.time', 'event.time']
const MSG_KEYS = ['msg', 'message', 'event', 'text', 'log.message', 'error.message', 'err']
/** identifying field some schemas put beside the message (euler `action`, structured loggers' `logger`) */
const TAG_KEYS = ['action', 'event_type', 'eventName', 'logger']

/** Read a dotted path (a.b.0.c) from a value. Literal dotted keys win. */
export function getPath(obj: unknown, path: string): unknown {
  if (obj == null || typeof obj !== 'object') return undefined
  if (path in (obj as object)) return (obj as Record<string, unknown>)[path]
  let cur: unknown = obj
  for (const p of path.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined
    cur = (cur as Record<string, unknown>)[p]
  }
  return cur
}

function firstKey(obj: unknown, keys: string[]): unknown {
  for (const k of keys) {
    const v = getPath(obj, k)
    if (v !== undefined && v !== null && v !== '') return v
  }
  return undefined
}

export function normLevel(v: unknown): Level {
  if (v === undefined || v === null) return 'other'
  if (typeof v === 'number') {
    // pino/bunyan style numeric levels
    if (v <= 10) return 'trace'
    if (v <= 20) return 'debug'
    if (v <= 30) return 'info'
    if (v <= 40) return 'warn'
    if (v <= 50) return 'error'
    return 'fatal'
  }
  const s = String(v).toLowerCase().trim()
  if (/^(trace|verbose|v|finest|finer)$/.test(s)) return 'trace'
  if (/^(debug|dbg|d|fine)$/.test(s)) return 'debug'
  if (/^(info|information|i|notice|log)$/.test(s)) return 'info'
  if (/^(warn|warning|w)$/.test(s)) return 'warn'
  if (/^(err|error|e|severe)$/.test(s)) return 'error'
  if (/^(fatal|crit|critical|alert|emerg|emergency|panic|f)$/.test(s)) return 'fatal'
  return 'other'
}

function stringify(v: unknown): string {
  if (v === undefined || v === null) return ''
  if (typeof v === 'string') return v
  try {
    return JSON.stringify(v) ?? ''
  } catch {
    return String(v)
  }
}

/** Plain-text level sniffing for non-JSON lines. */
function sniffLevel(line: string): Level {
  const m = line.match(/\b(TRACE|DEBUG|INFO|WARN(?:ING)?|ERROR|FATAL|CRITICAL)\b/)
  return m ? normLevel(m[1]) : 'other'
}

function makeEntry(idx: number, raw: string, data: unknown): Entry {
  const isObj = data !== null && typeof data === 'object'
  let level: Level
  let time = ''
  let msg = ''
  if (isObj) {
    level = normLevel(firstKey(data, LEVEL_KEYS))
    time = stringify(firstKey(data, TIME_KEYS))
    msg = stringify(firstKey(data, MSG_KEYS))
    const tag = stringify(firstKey(data, TAG_KEYS))
    // the tag is the more specific label when it swallows the message ("XTenantHost" -> "XTenantHost Header validation failed")
    if (tag && !msg.includes(tag)) msg = tag.includes(msg) ? tag : tag + ' · ' + msg
  } else {
    level = sniffLevel(raw)
    msg = raw
  }
  return { idx, data: isObj ? data : null, raw, level, time, msg, hay: raw.toLowerCase() }
}

/** Split text containing back-to-back JSON values (pretty-printed or not). */
export function splitConcatenated(text: string): string[] | null {
  const out: string[] = []
  let depth = 0
  let inStr = false
  let esc = false
  let start = -1
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inStr) {
      if (esc) esc = false
      else if (c === '\\') esc = true
      else if (c === '"') inStr = false
      continue
    }
    if (c === '"') {
      if (depth === 0) return null // stray string outside an object
      inStr = true
    } else if (c === '{' || c === '[') {
      if (depth === 0) start = i
      depth++
    } else if (c === '}' || c === ']') {
      depth--
      if (depth < 0) return null
      if (depth === 0) out.push(text.slice(start, i + 1))
    } else if (depth === 0 && !/\s|,/.test(c)) {
      return null // junk between values
    }
  }
  if (depth !== 0) return null
  return out
}

export interface ParseResult {
  entries: Entry[]
  format: 'ndjson' | 'json' | 'concatenated' | 'text' | 'empty'
  badLines: number
}

export function parseLogs(text: string): ParseResult {
  const t = text.replace(/^﻿/, '')
  if (!t.trim()) return { entries: [], format: 'empty', badLines: 0 }

  // 1. Whole document is one JSON value (array of logs, or single object)
  try {
    const v = JSON.parse(t)
    if (Array.isArray(v)) {
      return {
        entries: v.map((x, i) => makeEntry(i, stringify(x), x)),
        format: 'json',
        badLines: 0,
      }
    }
    if (v && typeof v === 'object') {
      // an object wrapping a log array, e.g. { logs: [...] } / { entries: [...] }
      const arr = Object.values(v).find((x) => Array.isArray(x) && x.length && typeof x[0] === 'object')
      if (arr && Object.keys(v).length <= 3) {
        return {
          entries: (arr as unknown[]).map((x, i) => makeEntry(i, stringify(x), x)),
          format: 'json',
          badLines: 0,
        }
      }
      return { entries: [makeEntry(0, t.trim(), v)], format: 'json', badLines: 0 }
    }
  } catch {
    /* fall through */
  }

  // 2. NDJSON: line-by-line
  const lines = t.split(/\r?\n/).filter((l) => l.trim() !== '')
  const parsed = lines.map((l) => {
    try {
      return { ok: true, v: JSON.parse(l) as unknown, l }
    } catch {
      return { ok: false, v: null, l }
    }
  })
  const okCount = parsed.filter((p) => p.ok).length
  if (okCount >= Math.max(1, Math.ceil(lines.length * 0.5))) {
    return {
      entries: parsed.map((p, i) => makeEntry(i, p.l, p.ok ? p.v : null)),
      format: 'ndjson',
      badLines: lines.length - okCount,
    }
  }

  // 3. Pretty-printed objects concatenated together
  const chunks = splitConcatenated(t)
  if (chunks && chunks.length) {
    const entries: Entry[] = []
    let bad = 0
    chunks.forEach((c, i) => {
      try {
        entries.push(makeEntry(i, c, JSON.parse(c)))
      } catch {
        bad++
        entries.push(makeEntry(i, c, null))
      }
    })
    return { entries, format: 'concatenated', badLines: bad }
  }

  // 4. Plain text lines
  return {
    entries: lines.map((l, i) => makeEntry(i, l, null)),
    format: 'text',
    badLines: 0,
  }
}

/* ---------------- search ---------------- */

interface Term {
  field?: string
  value: string
  neg: boolean
}

/** Tokenise a query: `field:value`, quoted phrases, `-term` to negate. */
export function parseQuery(q: string): Term[] {
  const terms: Term[] = []
  const re = /(-?)(?:([\w@.\-\[\]]+):)?(?:"([^"]*)"|(\S+))/g
  let m: RegExpExecArray | null
  while ((m = re.exec(q))) {
    const value = (m[3] ?? m[4] ?? '').toLowerCase()
    if (!value && !m[2]) continue
    terms.push({ field: m[2] || undefined, value, neg: m[1] === '-' })
  }
  return terms
}

function termMatches(e: Entry, t: Term): boolean {
  if (t.field) {
    const v = e.data ? getPath(e.data, t.field) : undefined
    if (v === undefined) return false
    return stringify(v).toLowerCase().includes(t.value)
  }
  return e.hay.includes(t.value)
}

export function matches(e: Entry, terms: Term[]): boolean {
  for (const t of terms) {
    const hit = termMatches(e, t)
    if (t.neg ? hit : !hit) return false
  }
  return true
}

/* ---------------- latency / transactions ---------------- */

// ponytail: keys without a unit suffix are read as milliseconds
const LAT_KEYS = ['latency_ms', 'duration_ms', 'elapsed_ms', 'took_ms', 'response_time_ms', 'latency', 'duration', 'elapsed']

/** Request latency in ms when the entry carries one. */
export function latencyOf(e: Entry): number | null {
  for (const k of LAT_KEYS) {
    const v = getPath(e.data, k)
    const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d+(\.\d+)?$/.test(v) ? +v : NaN
    if (n >= 0) return n
  }
  return null
}

export function fmtMs(ms: number): string {
  if (ms < 1000) return Math.round(ms) + ' ms'
  if (ms < 60_000) return (ms / 1000).toFixed(ms < 10_000 ? 2 : 1) + ' s'
  return Math.floor(ms / 60_000) + ' m ' + Math.round((ms % 60_000) / 1000) + ' s'
}

/** Entry time as epoch ms, or null. */
export const timeOf = (e: Entry) => (e.time ? (parseTime(e.time)?.ms ?? null) : null)

export const ID_KEYS = ['txn_id', 'order_id', 'request_id', 'trace_id', 'session_id', 'correlation_id']

export interface Txn {
  key: string
  id: string
  entries: Entry[]
  start: number | null
  /** ms from first to last stamped entry */
  span: number
  errors: number
  /** index (within entries) of the first error, or -1 */
  firstFail: number
  outcome: 'ok' | 'recovered' | 'failed'
  /** distinct `gateway` values in order (Euler routing / failover) */
  path: string[]
}

/** Group entries by the first id field each carries, oldest transaction first.
 *  ponytail: a line carrying only order_id lands in a different group than its txn_id siblings;
 *  merge ids (union-find) if that shows up in real logs. */
export function groupTxns(entries: Entry[]): Txn[] {
  const map = new Map<string, Txn>()
  for (const e of entries) {
    if (!e.data) continue
    const key = ID_KEYS.find((k) => { const v = getPath(e.data, k); return typeof v === 'string' || typeof v === 'number' })
    if (!key) continue
    const id = String(getPath(e.data, key))
    const g = map.get(key + id) ?? { key, id, entries: [], start: null, span: 0, errors: 0, firstFail: -1, outcome: 'ok', path: [] }
    map.set(key + id, g)
    g.entries.push(e)
  }
  const out = [...map.values()]
  for (const g of out) {
    const ts = g.entries.map(timeOf).filter((t): t is number => t !== null)
    g.start = ts.length ? Math.min(...ts) : null
    g.span = ts.length ? Math.max(...ts) - Math.min(...ts) : 0
    const bad = (e: Entry) => e.level === 'error' || e.level === 'fatal'
    g.errors = g.entries.filter(bad).length
    g.firstFail = g.entries.findIndex(bad)
    g.outcome = !g.errors ? 'ok' : bad(g.entries[g.entries.length - 1]) ? 'failed' : 'recovered'
    for (const e of g.entries) {
      const gw = getPath(e.data, 'gateway')
      if (typeof gw === 'string' && g.path[g.path.length - 1] !== gw) g.path.push(gw)
    }
  }
  return out.sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity))
}

/* ---------------- columns / export ---------------- */

/** Union of top-level keys, most common first, capped. Keys that never vary (schema_version,
 *  hostname, env...) are dropped while there is competition for the slots. */
export function columnsOf(entries: Entry[], cap = 12): string[] {
  const counts = new Map<string, number>()
  const seen = new Map<string, unknown>()
  const varies = new Set<string>()
  for (const e of entries.slice(0, 2000)) {
    if (e.data && typeof e.data === 'object' && !Array.isArray(e.data)) {
      for (const [k, v] of Object.entries(e.data as object)) {
        counts.set(k, (counts.get(k) || 0) + 1)
        const s = stringify(v)
        if (!seen.has(k)) seen.set(k, s)
        else if (seen.get(k) !== s) varies.add(k)
      }
    }
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k)
  const useful = ranked.filter((k) => varies.has(k))
  return (useful.length >= Math.min(cap, ranked.length) ? useful : [...useful, ...ranked.filter((k) => !varies.has(k))]).slice(0, cap)
}

function csvCell(v: unknown): string {
  const s = stringify(v)
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

export type ExportFmt = 'jsonl' | 'json' | 'csv' | 'txt'

export function exportEntries(entries: Entry[], fmt: ExportFmt): { text: string; mime: string; ext: string } {
  switch (fmt) {
    case 'jsonl':
      return {
        text: entries.map((e) => (e.data ? JSON.stringify(e.data) : e.raw)).join('\n'),
        mime: 'application/x-ndjson',
        ext: 'jsonl',
      }
    case 'json':
      return {
        text: JSON.stringify(entries.map((e) => (e.data ?? e.raw)), null, 2),
        mime: 'application/json',
        ext: 'json',
      }
    case 'csv': {
      const cols = columnsOf(entries, 60)
      const hasRaw = entries.some((e) => !e.data)
      const header = hasRaw ? [...cols, '_raw'] : cols
      const rows = entries.map((e) => {
        const cells = cols.map((c) => (e.data ? csvCell(getPath(e.data, c)) : ''))
        if (hasRaw) cells.push(e.data ? '' : csvCell(e.raw))
        return cells.join(',')
      })
      return { text: [header.map(csvCell).join(','), ...rows].join('\n'), mime: 'text/csv', ext: 'csv' }
    }
    default:
      return { text: entries.map((e) => e.raw).join('\n'), mime: 'text/plain', ext: 'txt' }
  }
}

export function download(text: string, mime: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
