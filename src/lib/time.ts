/** Time parsing for the Time tool. No imports (node-checkable). */

export type Parsed = { ms: number; how: string }

/** Epoch seconds / ms / µs / ns (by magnitude), or anything Date can parse. */
export type Unit = 'auto' | 's' | 'ms'

/** `unit` forces how a bare number is read; 'auto' guesses from its size. */
export function parseTime(input: string, unit: Unit = 'auto'): Parsed | null {
  const s = input.trim()
  if (!s) return null
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    const n = +s
    const a = Math.abs(n)
    // ponytail: magnitude heuristic — dates before 1973 given in ms are read as seconds; use ISO for those
    if (unit !== 'auto') return { ms: unit === 's' ? n * 1000 : n, how: 'epoch ' + (unit === 's' ? 'seconds' : 'milliseconds') + ' (forced)' }
    const [ms, how] = a < 1e11 ? [n * 1000, 'seconds'] : a < 1e14 ? [n, 'milliseconds'] : a < 1e17 ? [n / 1e3, 'microseconds'] : [n / 1e6, 'nanoseconds']
    return isNaN(ms) ? null : { ms, how: 'epoch ' + how }
  }
  // no zone given → Date would assume local for date-times; say so
  const ms = Date.parse(s)
  if (isNaN(ms)) return null
  const hasZone = /(z|[+-]\d\d:?\d\d)$/i.test(s) || /\bGMT|UTC\b/i.test(s)
  return { ms, how: hasZone || /^\d{4}-\d\d-\d\d$/.test(s) ? 'date string' : 'date string (no zone → local time)' }
}

export function relative(ms: number, now = Date.now()): string {
  const d = ms - now
  const a = Math.abs(d)
  const units: [number, string][] = [[31536e6, 'year'], [2592e6, 'month'], [864e5, 'day'], [36e5, 'hour'], [6e4, 'minute'], [1e3, 'second']]
  for (const [u, n] of units) {
    if (a >= u) {
      const v = Math.floor(a / u)
      return d < 0 ? `${v} ${n}${v > 1 ? 's' : ''} ago` : `in ${v} ${n}${v > 1 ? 's' : ''}`
    }
  }
  return 'now'
}

const TIME_KEY = /time|(^|_)ts$|_at$|date|^exp$|^iat$|^nbf$|created|updated|expir/i

/** Epoch ms when a JSON field looks like a timestamp, else null. Strings need a year (or, under a
 *  time-ish key, an epoch) so Date.parse's leniency doesn't decode names; bare numbers count only
 *  under a time-ish key or as 13-digit epoch ms. Only years 2000–2100, so ids and durations stay numbers. */
export function timestampIn(key: string | number | null, v: unknown): number | null {
  const tk = typeof key === 'string' && TIME_KEY.test(key)
  const s = typeof v === 'string' ? v.trim() : typeof v === 'number' && (tk || /^\d{13}$/.test(String(v))) ? String(v) : null
  if (!s || s.length > 40 || !(tk ? /\d{4}/ : /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d|^\d{13}$/).test(s)) return null
  const p = parseTime(s)
  const y = p && new Date(p.ms).getFullYear()
  return p && y && y >= 2000 && y <= 2100 ? p.ms : null
}
