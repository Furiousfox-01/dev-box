/** Pure helpers for the Columns tool: delimited text → table, and back out. No imports (node-checkable). */

export type Delim = 'auto' | ',' | '\t' | ';' | '|' | 'space' | 'json'

/** Length of the longest row. A loop, not Math.max(...rows), which overflows the stack past ~100k rows. */
export function widest(rows: ArrayLike<unknown>[]): number {
  let w = 0
  for (const r of rows) if (r.length > w) w = r.length
  return w
}

/** Quote-aware split of the whole text into rows of cells (RFC 4180 style, "" escapes a quote). */
export function parseDelimited(text: string, d: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') (cell += '"'), i++
        else q = false
      } else cell += c
    } else if (c === '"' && !cell) q = true
    else if (c === d) (row.push(cell), (cell = ''))
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (cell || row.length) (row.push(cell), rows.push(row))
  return rows
}

/** Whitespace-aligned output (ps, docker ps, df…): split on tabs or runs of 2+ spaces. */
export function parseSpaces(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => l.trim().split(/ {2,}|\t+/))
}

export function detect(text: string): Exclude<Delim, 'auto'> {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 20)
  let best: Exclude<Delim, 'auto'> = 'space'
  let bestScore = 0
  for (const d of [',', '\t', ';', '|'] as const) {
    const counts = lines.map((l) => parseDelimited(l, d)[0]?.length ?? 1)
    const n = counts[0]
    // consistent column count > 1 on every sampled line
    const score = n > 1 ? counts.filter((c) => c === n).length * n : 0
    if (score > bestScore) (best = d), (bestScore = score)
  }
  return best
}

const jsonCell = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v))

/**
 * Walk a dotted path, fanning out through arrays: on an array a numeric segment indexes it,
 * any other segment is read from every element. So `_source` on ES hits, or `hits.hits._source`
 * on a whole ES response, both land on the list of _source objects.
 */
export function pick(value: unknown, path: string): unknown[] {
  let cur: unknown[] = [value]
  for (const seg of path.split('.')) {
    const next: unknown[] = []
    for (const x of cur) {
      if (x == null || typeof x !== 'object') continue
      if (Array.isArray(x) && !/^\d+$/.test(seg)) for (const e of x) read(e, seg, next)
      else read(x, seg, next)
    }
    cur = next
  }
  return cur
}
function read(x: unknown, seg: string, out: unknown[]) {
  if (x == null || typeof x !== 'object') return
  const v = (x as Record<string, unknown>)[seg]
  if (v !== undefined) out.push(v)
}

const flatten = (xs: unknown[]) => xs.flatMap((x) => (Array.isArray(x) ? x : [x]))

/** Parsed JSON documents of a paste: one value, or one per line (NDJSON). null when it is not JSON. */
export function jsonRoots(text: string): unknown[] | null {
  const t = text.trim()
  if (!t || (t[0] !== '[' && t[0] !== '{')) return null
  try {
    return [JSON.parse(t)]
  } catch {
    try {
      return t.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l) as unknown)
    } catch {
      return null
    }
  }
}

/**
 * JSON array, single object, or NDJSON → header row + value rows. null when the text is not JSON.
 * `path` (dotted, e.g. data.items, _source, hits.hits._source) tables a nested value instead.
 * Nested objects and short arrays inside a record become dotted columns (err.code, tags.0).
 */
export function parseJson(text: string, path = ''): string[][] | null {
  const roots = jsonRoots(text)
  if (!roots) return null
  const p = path.trim()
  const items = flatten(p ? roots.flatMap((r) => pick(r, p)) : roots)
  if (!items.length) return []
  // primitives (or arrays) rather than records: one unnamed column
  if (!items.every((x) => x && typeof x === 'object' && !Array.isArray(x))) return [['value'], ...items.map((x) => [jsonCell(x)])]
  const recs = items.map((o) => {
    const out: Record<string, string> = {}
    spread(o as object, '', out)
    return out
  })
  const keys: string[] = []
  for (const r of recs) for (const k of Object.keys(r)) if (!keys.includes(k)) keys.push(k)
  return [keys, ...recs.map((r) => keys.map((k) => r[k] ?? ''))]
}

/** arrays longer than this stay one JSON cell, so a 500-element field can't become 500 columns */
const MAX_SPREAD = 16

/** record → flat { 'err.code': cell, 'tags.0': cell }. Empty objects/arrays stay a leaf cell. */
function spread(o: object, prefix: string, out: Record<string, string>) {
  for (const [k, v] of Object.entries(o)) {
    const key = prefix + k
    const deep = v !== null && typeof v === 'object' && (Array.isArray(v) ? v.length > 0 && v.length <= MAX_SPREAD : Object.keys(v).length > 0)
    if (deep) spread(v as object, key + '.', out)
    else out[key] = jsonCell(v)
  }
}

export function parse(text: string, d: Delim, path = ''): { rows: string[][]; delim: Exclude<Delim, 'auto'> } {
  if (d === 'auto' || d === 'json') {
    const rows = parseJson(text, path)
    if (rows || d === 'json') return { rows: rows ?? [], delim: 'json' }
  }
  const delim = d === 'auto' ? detect(text) : (d as Exclude<Delim, 'auto' | 'json'>)
  return { rows: delim === 'space' ? parseSpaces(text) : parseDelimited(text, delim), delim }
}

export type OutFmt = 'csv' | 'tsv' | 'json' | 'md'

const csvCell = (v: string, d: string) => (/["\n\r]/.test(v) || v.includes(d) ? '"' + v.replace(/"/g, '""') + '"' : v)

export function format(head: string[], body: string[][], fmt: OutFmt): { text: string; mime: string; ext: string } {
  if (fmt === 'json') {
    const objs = body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])))
    return { text: JSON.stringify(objs, null, 2), mime: 'application/json', ext: 'json' }
  }
  if (fmt === 'md') {
    const c = (v: string) => v.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ')
    const lines = ['| ' + head.map(c).join(' | ') + ' |', '|' + head.map(() => ' --- ').join('|') + '|', ...body.map((r) => '| ' + head.map((_, i) => c(r[i] ?? '')).join(' | ') + ' |')]
    return { text: lines.join('\n'), mime: 'text/markdown', ext: 'md' }
  }
  const d = fmt === 'csv' ? ',' : '\t'
  const line = (r: string[]) => r.map((v) => csvCell(v, d)).join(d)
  return { text: [line(head), ...body.map(line)].join('\n'), mime: fmt === 'csv' ? 'text/csv' : 'text/tab-separated-values', ext: fmt }
}
