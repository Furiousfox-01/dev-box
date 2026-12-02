export const words = (s: string) =>
  s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean)

const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
const lower = (s: string) => s.toLowerCase()

export const CASES: Record<string, (s: string) => string> = {
  lowercase: (s) => s.toLowerCase(),
  UPPERCASE: (s) => s.toUpperCase(),
  'Title Case': (s) => words(s).map(cap).join(' '),
  'Sentence case': (s) => { const t = words(s).map(lower).join(' '); return t.charAt(0).toUpperCase() + t.slice(1) },
  camelCase: (s) => words(s).map((w, i) => (i ? cap(w) : lower(w))).join(''),
  PascalCase: (s) => words(s).map(cap).join(''),
  snake_case: (s) => words(s).map(lower).join('_'),
  SCREAMING_SNAKE: (s) => words(s).map((w) => w.toUpperCase()).join('_'),
  'kebab-case': (s) => words(s).map(lower).join('-'),
  'dot.case': (s) => words(s).map(lower).join('.'),
  slug: (s) => words(s.normalize('NFD').replace(/\p{M}/gu, '')).map(lower).join('-'),
}

/** Apply a case conversion to every line, leaving blank lines alone. */
export const convertCase = (text: string, name: string) => text.split('\n').map((l) => (l.trim() ? CASES[name](l) : l)).join('\n')

export const LINE_OPS: Record<string, (lines: string[]) => string[]> = {
  'sort A→Z': (l) => [...l].sort((a, b) => a.localeCompare(b)),
  'sort Z→A': (l) => [...l].sort((a, b) => b.localeCompare(a)),
  unique: (l) => [...new Set(l)],
  reverse: (l) => [...l].reverse(),
  'trim lines': (l) => l.map((x) => x.trim()),
  'drop empty': (l) => l.filter((x) => x.trim()),
  shuffle: (l) => l.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]),
}

/** One value per line → JSON array of strings. Lines are trimmed (pasted lists carry \r and spaces); blanks dropped. */
export const linesToArray = (text: string) =>
  '[' + text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => JSON.stringify(l)).join(', ') + ']'

export function counts(s: string) {
  return {
    chars: [...s].length,
    bytes: new TextEncoder().encode(s).length,
    words: s.trim() ? s.trim().split(/\s+/).length : 0,
    lines: s ? s.split('\n').length : 0,
  }
}
