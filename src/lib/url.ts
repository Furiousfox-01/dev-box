export interface Parsed {
  parts: [string, string][]
  params: [string, string][]
}

/** Parse a full URL, or a bare query string like `a=1&b=2`. Throws a readable error. */
export function parseUrl(input: string): Parsed {
  const s = input.trim()
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s) && s.includes('=') && !s.includes('/')) {
    return { parts: [], params: [...new URLSearchParams(s.replace(/^\?/, ''))] }
  }
  let u: URL
  try {
    u = new URL(s)
  } catch {
    try {
      u = new URL('https://' + s)
    } catch {
      throw new Error('not a URL (try including https://)')
    }
  }
  const parts: [string, string][] = [
    ['protocol', u.protocol],
    ['username', u.username],
    ['password', u.password],
    ['host', u.hostname],
    ['port', u.port],
    ['path', u.pathname],
    ['hash', u.hash],
  ]
  return { parts: parts.filter(([, v]) => v), params: [...u.searchParams] }
}

/** Put edited params back into the input, keeping everything else as typed. */
export function withParams(input: string, params: [string, string][]): string {
  const s = input.trim()
  const q = new URLSearchParams(params).toString()
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s) && s.includes('=') && !s.includes('/')) return q
  const h = s.indexOf('#')
  let i = s.indexOf('?')
  if (h >= 0 && i > h) i = -1 // a ? after # belongs to the fragment
  const base = s.slice(0, i >= 0 ? i : h >= 0 ? h : s.length)
  return base + (q ? '?' + q : '') + (h >= 0 ? s.slice(h) : '')
}

export const enc = (s: string) => encodeURIComponent(s)
export function dec(s: string): string {
  try {
    return decodeURIComponent(s.replace(/\+/g, ' '))
  } catch {
    throw new Error('malformed % escape')
  }
}
