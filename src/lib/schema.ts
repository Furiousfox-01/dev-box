/** Infer a schema from sample JSON: every sample is merged, so a key missing from some objects becomes optional. */
interface Node {
  types: Set<string>
  n: number // times seen
  objs: number // how many of those were objects
  props?: Map<string, Node>
  items?: Node
  fmt?: string | null // string format shared by every string seen; null = mixed
}
const node = (): Node => ({ types: new Set(), n: 0, objs: 0 })

const FORMATS: [string, RegExp][] = [
  ['date-time', /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)?$/],
  ['date', /^\d{4}-\d\d-\d\d$/],
  ['uuid', /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i],
  ['email', /^[^\s@]+@[^\s@]+\.[^\s@]+$/],
  ['uri', /^https?:\/\/\S+$/],
]

function add(nd: Node, v: unknown) {
  nd.n++
  if (v === null) nd.types.add('null')
  else if (Array.isArray(v)) {
    nd.types.add('array')
    nd.items ??= node()
    for (const e of v) add(nd.items, e)
  } else if (typeof v === 'object') {
    nd.types.add('object')
    nd.objs++
    nd.props ??= new Map()
    for (const [k, x] of Object.entries(v as object)) {
      if (!nd.props.has(k)) nd.props.set(k, node())
      add(nd.props.get(k)!, x)
    }
  } else if (typeof v === 'string') {
    nd.types.add('string')
    const f = FORMATS.find(([, re]) => re.test(v))?.[0] ?? null
    nd.fmt = nd.fmt === undefined ? f : nd.fmt === f ? f : null
  } else if (typeof v === 'number') nd.types.add(Number.isInteger(v) ? 'integer' : 'number')
  else nd.types.add(typeof v) // boolean
}

export function infer(samples: unknown[]): Node {
  const root = node()
  for (const s of samples) add(root, s)
  return root
}

/** a root array means "many samples of the element", so an array of rows gives the row's schema */
export function inferRoot(v: unknown): { root: Node; isList: boolean } {
  const isList = Array.isArray(v) && v.length > 0 && v.every((x) => x !== null && typeof x === 'object' && !Array.isArray(x))
  return { root: infer(isList ? (v as unknown[]) : [v]), isList }
}

const typesOf = (nd: Node) => {
  const t = [...nd.types]
  return t.includes('integer') && t.includes('number') ? t.filter((x) => x !== 'integer') : t
}
const required = (nd: Node) => [...(nd.props ?? [])].filter(([, p]) => p.n === nd.objs).map(([k]) => k)

function js(nd: Node): Record<string, unknown> {
  const t = typesOf(nd)
  const o: Record<string, unknown> = {}
  if (t.length) o.type = t.length === 1 ? t[0] : t
  if (nd.fmt) o.format = nd.fmt
  if (nd.props) {
    o.properties = Object.fromEntries([...nd.props].map(([k, p]) => [k, js(p)]))
    const req = required(nd)
    if (req.length) o.required = req
  }
  if (nd.items && nd.items.n) o.items = js(nd.items)
  return o
}

export function toJsonSchema(v: unknown, title = 'Root'): string {
  const { root } = inferRoot(v)
  return JSON.stringify({ $schema: 'https://json-schema.org/draft/2020-12/schema', title, ...js(root) }, null, 2)
}

const pascal = (s: string) => s.replace(/(^|[^A-Za-z0-9]+)([A-Za-z0-9])/g, (_, __, c: string) => c.toUpperCase()).replace(/[^A-Za-z0-9]/g, '') || 'Item'
const ident = (k: string) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k))

export function toTypeScript(v: unknown, rootName = 'Root'): string {
  const { root, isList } = inferRoot(v)
  const out: string[] = []
  const names = new Set<string>()
  const uniq = (base: string) => {
    let n = base
    for (let i = 2; names.has(n); i++) n = base + i
    names.add(n)
    return n
  }
  function ty(nd: Node, hint: string): string {
    const parts = typesOf(nd).map((t) => {
      if (t === 'integer' || t === 'number') return 'number'
      if (t === 'array') return nd.items?.n ? `${wrap(ty(nd.items, hint + 'Item'))}[]` : 'unknown[]'
      if (t === 'object') {
        if (!nd.props?.size) return 'Record<string, unknown>'
        const name = uniq(pascal(hint))
        const i = out.length
        out.push('') // reserve so parents print before children
        const req = new Set(required(nd))
        const body = [...nd.props].map(([k, p]) => `  ${ident(k)}${req.has(k) ? '' : '?'}: ${ty(p, k)}`).join('\n')
        out[i] = `export interface ${name} {\n${body}\n}`
        return name
      }
      return t
    })
    return parts.join(' | ') || 'unknown'
  }
  const wrap = (s: string) => (s.includes(' | ') ? `(${s})` : s)
  const top = ty(root, rootName)
  if (!out.length || !out.some((s) => s.startsWith(`export interface ${top} `))) out.push(`export type ${uniq(pascal(rootName))} = ${top}`)
  return out.join('\n\n') + (isList ? `\n\n// the input was a list: use ${top}[]` : '')
}

export function toSql(v: unknown, table = 'items'): string {
  const { root } = inferRoot(v)
  if (!root.props?.size) return '-- needs a JSON object (or a list of objects) to make a table'
  const req = new Set(required(root))
  const col = (k: string, p: Node) => {
    const t = typesOf(p).filter((x) => x !== 'null')
    const nullable = !req.has(k) || p.types.has('null')
    let sql = 'JSONB'
    if (t.length === 1) {
      const f = p.fmt
      if (t[0] === 'integer') sql = 'BIGINT'
      else if (t[0] === 'number') sql = 'DOUBLE PRECISION'
      else if (t[0] === 'boolean') sql = 'BOOLEAN'
      else if (t[0] === 'string') sql = f === 'date-time' ? 'TIMESTAMPTZ' : f === 'date' ? 'DATE' : f === 'uuid' ? 'UUID' : 'TEXT'
    } else if (!t.length) sql = 'TEXT'
    return `  "${k.replace(/"/g, '""')}" ${sql}${nullable ? '' : ' NOT NULL'}`
  }
  return `CREATE TABLE "${table}" (\n${[...root.props].map(([k, p]) => col(k, p)).join(',\n')}\n);`
}
