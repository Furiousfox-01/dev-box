import { parse as yamlParse, stringify as yamlStringify } from 'yaml'
import { parse as tomlParse, stringify as tomlStringify } from 'smol-toml'

export type Fmt = 'json' | 'yaml' | 'toml'
export const FMTS: Fmt[] = ['json', 'yaml', 'toml']

export function parseAs(text: string, fmt: Fmt): unknown {
  if (fmt === 'json') return JSON.parse(text)
  if (fmt === 'yaml') return yamlParse(text)
  return tomlParse(text, { integersAsBigInt: 'asNeeded' })
}

// TOML parses big ints as bigint, which JSON/YAML writers can't take: keep them exact as strings
const plain = (_: string, v: unknown) => (typeof v === 'bigint' ? (Number.isSafeInteger(Number(v)) ? Number(v) : v.toString()) : v)

/** TOML documents are tables, so a top-level array gets wrapped under this key (`[[items]]` for objects). */
export const ROOT_KEY = 'items'

export function stringifyAs(v: unknown, fmt: Fmt, indent = 2, rootKey = ROOT_KEY): string {
  if (fmt === 'json') return JSON.stringify(v, plain, indent) ?? ''
  const clean = JSON.parse(JSON.stringify(v, plain)) // drop Date class instances etc; dates become ISO strings
  if (fmt === 'yaml') return yamlStringify(clean, { indent: indent || 2 })
  if (clean === null || typeof clean !== 'object') throw new Error('TOML needs an object or array at the top level')
  const doc = Array.isArray(clean) ? { [rootKey.trim() || ROOT_KEY]: clean } : clean
  const at = findNull(doc, '')
  if (at !== null) throw new Error(`TOML has no null (at ${at || 'the top level'}); the writer would silently drop it`)
  return tomlStringify(doc)
}

function findNull(v: unknown, path: string): string | null {
  if (v === null) return path
  if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      const r = findNull(x, Array.isArray(v) ? `${path}[${k}]` : path ? `${path}.${k}` : k)
      if (r !== null) return r
    }
  }
  return null
}

/** Best guess of what the pasted text is. JSON is strict, so try it first; TOML needs `key =` or `[table]` lines. */
export function detect(text: string): Fmt {
  try {
    JSON.parse(text)
    return 'json'
  } catch {}
  if (/^\s*(\[[^\]\n]+\]|[\w."'-]+\s*=)/m.test(text)) {
    try {
      tomlParse(text)
      return 'toml'
    } catch {}
  }
  return 'yaml'
}

export function convert(text: string, from: Fmt, to: Fmt, indent = 2, rootKey = ROOT_KEY): string {
  return stringifyAs(parseAs(text, from), to, indent, rootKey)
}
