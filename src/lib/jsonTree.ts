/** Tree model for the JSON tool's interactive view: flatten what's open, search, paths. Pure (node-checkable). */

export type Seg = string | number
export type Kind = 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null'

export interface Row {
  id: string
  segs: Seg[]
  depth: number
  key: Seg | null
  kind: Kind
  value: unknown
  /** child count for containers */
  size: number
  open: boolean
  /** container that was decoded from a JSON string (nested-strings mode) */
  fromString: boolean
}

export const kindOf = (v: unknown): Kind =>
  v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'object' ? 'object' : (typeof v as Kind)

const IDENT = /^[A-Za-z_$][\w$]*$/

/** jq-style path: `.cards[1].brand`, root is `.` */
export function jqPath(segs: Seg[]): string {
  const s = segs.map((k) => (typeof k === 'number' ? `[${k}]` : IDENT.test(k) ? '.' + k : `[${JSON.stringify(k)}]`)).join('')
  return s.startsWith('.') ? s : '.' + s
}

/** Stable row id. */
export const idOf = (segs: Seg[]) => JSON.stringify(segs)

function children(v: unknown): [Seg, unknown][] {
  if (Array.isArray(v)) return v.map((x, i) => [i, x])
  if (v && typeof v === 'object') return Object.entries(v)
  return []
}

/** Replace string values holding a JSON object/array with the parsed value; `marks` records them. */
export function decodeNested(v: unknown, marks: WeakSet<object>): unknown {
  if (typeof v === 'string') {
    const t = v.trim()
    if ((t[0] === '{' && t.endsWith('}')) || (t[0] === '[' && t.endsWith(']'))) {
      try {
        const p = JSON.parse(t)
        if (p && typeof p === 'object') {
          const d = decodeNested(p, marks) as object
          marks.add(d)
          return d
        }
      } catch {}
    }
    return v
  }
  if (Array.isArray(v)) return v.map((x) => decodeNested(x, marks))
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decodeNested(x, marks)]))
  return v
}

/** Visible rows: the root plus every child of an open container. */
export function flatten(root: unknown, open: Set<string>, marks?: WeakSet<object>, cap = 20000): Row[] {
  const out: Row[] = []
  const walk = (v: unknown, segs: Seg[], key: Seg | null) => {
    if (out.length >= cap) return
    const kind = kindOf(v)
    const id = idOf(segs)
    const box = kind === 'object' || kind === 'array'
    const kids = box ? children(v) : []
    const isOpen = box && open.has(id)
    out.push({ id, segs, depth: segs.length, key, kind, value: v, size: kids.length, open: isOpen, fromString: box && !!marks?.has(v as object) })
    if (isOpen) for (const [k, c] of kids) walk(c, [...segs, k], k)
  }
  walk(root, [], null)
  return out
}

/** Ids of every container shallower than `depth` (Infinity = all). */
export function containers(root: unknown, depth = Infinity, cap = 50000): Set<string> {
  const s = new Set<string>()
  const walk = (v: unknown, segs: Seg[]) => {
    if (s.size >= cap || segs.length >= depth) return
    const kids = children(v)
    if (!kids.length && kindOf(v) !== 'object' && kindOf(v) !== 'array') return
    s.add(idOf(segs))
    for (const [k, c] of kids) walk(c, [...segs, k])
  }
  walk(root, [])
  return s
}

/** Paths whose key or primitive value contains `q` (case-insensitive), in document order. */
export function search(root: unknown, q: string, cap = 5000): Seg[][] {
  const needle = q.toLowerCase()
  const hits: Seg[][] = []
  if (!needle) return hits
  const walk = (v: unknown, segs: Seg[]) => {
    if (hits.length >= cap) return
    const k = segs[segs.length - 1]
    const box = v !== null && typeof v === 'object'
    if ((typeof k === 'string' && k.toLowerCase().includes(needle)) || (!box && String(v).toLowerCase().includes(needle))) hits.push(segs)
    for (const [ck, c] of children(v)) walk(c, [...segs, ck])
  }
  walk(root, [])
  return hits
}

/** Ids of the containers that must be open for `segs` to be visible. */
export const ancestors = (segs: Seg[]) => segs.map((_, i) => idOf(segs.slice(0, i)))

/** A filter that is a plain path (`.a[0].b`, `$.a.b`, `a.0.b`) → segments; anything jq-only → null. */
export function simplePath(q: string): Seg[] | null {
  let s = q.trim().replace(/^\$/, '')
  if (!s || s === '.') return []
  const bare = s.replace(/\["(?:[^"\\]|\\.)*"\]/g, '')
  if (!/^[\w$.\-[\]]*$/.test(bare) || /\.\.|\[\]/.test(bare)) return null
  const segs: Seg[] = []
  const re = /\.?(?:([\w$-]+)|\[(\d+)\]|\["((?:[^"\\]|\\.)*)"\])/gy
  let m: RegExpExecArray | null
  while (s && (m = re.exec(s))) {
    segs.push(m[2] !== undefined ? +m[2] : m[3] !== undefined ? JSON.parse('"' + m[3] + '"') : /^\d+$/.test(m[1]) ? +m[1] : m[1])
    if (re.lastIndex === s.length) return segs
  }
  return null
}

export function at(root: unknown, segs: Seg[]): unknown {
  let v = root
  for (const k of segs) {
    if (v === null || typeof v !== 'object') return undefined
    v = (v as Record<string, unknown>)[k as string]
  }
  return v
}
