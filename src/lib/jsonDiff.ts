/** Structural diff of two JSON values for the Diff tool's tree view. Pure (node-checkable). */
import { kindOf, idOf, type Seg, type Kind } from './jsonTree.ts'

export type Status = 'same' | 'added' | 'removed' | 'changed'

export interface DNode {
  segs: Seg[]
  key: Seg | null
  status: Status
  /** kind on the side that exists (B wins when both do) */
  kind: Kind
  a?: unknown
  b?: unknown
  children: DNode[]
  /** changed leaves at or under this node */
  changes: number
}

const isBox = (v: unknown) => v !== null && typeof v === 'object'

/** Objects match by key (A's order, then keys new in B; or sorted), arrays by index.
 *  ponytail: arrays compare positionally, so an insert at the front marks every later item changed;
 *  match items by an id field or LCS if that bites. */
export function diffJson(a: unknown, b: unknown, sort = false, segs: Seg[] = [], key: Seg | null = null): DNode {
  const ka = kindOf(a), kb = kindOf(b)
  const node: DNode = { segs, key, status: 'same', kind: kb, a, b, children: [], changes: 0 }
  if (ka === kb && isBox(a)) {
    const keys: Seg[] = Array.isArray(a)
      ? Array.from({ length: Math.max(a.length, (b as unknown[]).length) }, (_, i) => i)
      : [...new Set([...Object.keys(a as object), ...Object.keys(b as object)])]
    if (sort && !Array.isArray(a)) keys.sort()
    for (const k of keys) {
      const has = (v: unknown) => (Array.isArray(v) ? (k as number) < v.length : Object.hasOwn(v as object, k))
      const ca = (a as Record<string, unknown>)[k as string], cb = (b as Record<string, unknown>)[k as string]
      const child = !has(a) ? side(cb, 'added', [...segs, k], k) : !has(b) ? side(ca, 'removed', [...segs, k], k) : diffJson(ca, cb, sort, [...segs, k], k)
      node.children.push(child)
      node.changes += child.changes
    }
    if (node.changes) node.status = 'changed'
    return node
  }
  if (ka !== kb || a !== b) {
    node.status = 'changed'
    node.changes = 1
  }
  return node
}

/** A subtree that exists on one side only. */
function side(v: unknown, status: 'added' | 'removed', segs: Seg[], key: Seg): DNode {
  const kids = isBox(v) ? (Array.isArray(v) ? v.map((x, i) => [i, x] as const) : Object.entries(v as object)) : []
  const children = kids.map(([k, x]) => side(x, status, [...segs, k], k))
  return { segs, key, status, kind: kindOf(v), [status === 'added' ? 'b' : 'a']: v, children, changes: 1 }
}

export interface DRow { node: DNode; id: string; depth: number; open: boolean }

/** Visible rows; `only` hides unchanged nodes. */
export function flattenDiff(root: DNode, open: Set<string>, only = false): DRow[] {
  const out: DRow[] = []
  const walk = (n: DNode) => {
    if (only && n.status === 'same' && n.segs.length) return
    const id = idOf(n.segs)
    const isOpen = n.children.length > 0 && open.has(id)
    out.push({ node: n, id, depth: n.segs.length, open: isOpen })
    if (isOpen) n.children.forEach(walk)
  }
  walk(root)
  return out
}

/** Ids of containers to open: `depth` levels, or (depth = 'changes') every container holding a change. */
export function openIds(root: DNode, depth: number | 'changes'): Set<string> {
  const s = new Set<string>()
  const walk = (n: DNode) => {
    if (!n.children.length) return
    if (depth === 'changes' ? n.changes === 0 || n.status !== 'changed' : n.segs.length >= depth) return
    s.add(idOf(n.segs))
    n.children.forEach(walk)
  }
  walk(root)
  return s
}

/** Nodes whose key or primitive value (either side) contains `q`. */
export function searchDiff(root: DNode, q: string, cap = 5000): DNode[] {
  const n = q.toLowerCase()
  const hits: DNode[] = []
  if (!n) return hits
  const prim = (v: unknown) => v !== undefined && !isBox(v) && String(v).toLowerCase().includes(n)
  const walk = (d: DNode) => {
    if (hits.length >= cap) return
    if ((typeof d.key === 'string' && d.key.toLowerCase().includes(n)) || prim(d.a) || prim(d.b)) hits.push(d)
    d.children.forEach(walk)
  }
  walk(root)
  return hits
}

/* ---------- revert: copy one side's value into the other ---------- */

/** A string holding a JSON object/array, parsed; else null. Lets paths cross decoded strings. */
function inner(v: unknown): unknown {
  if (typeof v !== 'string' || !/^\s*[[{]/.test(v)) return null
  try { const p = JSON.parse(v); return isBox(p) ? p : null } catch { return null }
}

/** Value at `segs`, looking inside JSON-holding strings on the way. */
export function getIn(root: unknown, segs: Seg[]): unknown {
  let v = root
  for (const k of segs) {
    if (!isBox(v)) v = inner(v)
    if (!isBox(v)) return undefined
    v = (v as Record<string, unknown>)[k as string]
  }
  return v
}

/** Copy of `root` with `segs` set to `v`, or removed when `del`. Strings holding JSON along the path
 *  are parsed, edited and re-stringified compactly. Array sets past the end insert. */
export function setIn(root: unknown, segs: Seg[], v: unknown, del = false): unknown {
  if (!segs.length) return v
  if (!isBox(root)) {
    const p = inner(root)
    return p ? JSON.stringify(setIn(p, segs, v, del)) : root
  }
  const [k, ...rest] = segs
  const arr = Array.isArray(root)
  const c: Record<string, unknown> | unknown[] = arr ? [...(root as unknown[])] : { ...(root as object) }
  if (rest.length) (c as Record<string, unknown>)[k as string] = setIn((c as Record<string, unknown>)[k as string], rest, v, del)
  else if (arr) {
    const a = c as unknown[]
    if (del) a.splice(k as number, 1)
    else if ((k as number) >= a.length) a.splice(k as number, 0, v)
    else a[k as number] = v
  } else if (del) delete (c as Record<string, unknown>)[k as string]
  else (c as Record<string, unknown>)[k as string] = v
  return c
}

/** `to` with the node at `segs` made equal to `from`'s (removed if `from` lacks it). */
export function adopt(from: unknown, to: unknown, segs: Seg[]): unknown {
  const v = getIn(from, segs)
  return setIn(to, segs, v, v === undefined)
}

/** Re-serialise in the input's own style: minified stays minified, else its indent. */
export function restyle(v: unknown, like: string): string {
  if (!like.trim().includes('\n')) return JSON.stringify(v)
  const ind = like.match(/\n(\t| +)["\]}]/)?.[1] ?? '  '
  return JSON.stringify(v, null, ind)
}
