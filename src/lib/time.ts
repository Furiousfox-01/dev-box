/** Time parsing for the Time tool. No imports (node-checkable). */

/** `frac`: the input's own fraction-of-second digits when finer than ms (e.g. '730315'), so µs/ns survive. */
export type Parsed = { ms: number; how: string; frac?: string }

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
    // µs / ns integers: keep the sub-second digits exactly (ns epochs exceed float precision)
    const digits = how === 'microseconds' ? 6 : how === 'nanoseconds' ? 9 : 0
    const frac = digits && n >= 0 && /^\d+$/.test(s) ? s.slice(-digits) : undefined
    return isNaN(ms) ? null : { ms, how: 'epoch ' + how, frac }
  }
  // ISO-ish date-times as Python / Postgres print them: space for T, µs/ns fractions, +00 / +0530 offsets.
  // Safari's Date.parse rejects all of those (Chrome is lenient), so normalise to strict ISO first.
  const iso = s.match(/^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d(?::\d\d)?)(?:\.(\d+))?\s*(Z|[+-]\d\d(?::?\d\d)?)?$/i)
  const t = iso
    ? `${iso[1]}T${iso[2]}${iso[3] ? '.' + iso[3].slice(0, 3).padEnd(3, '0') : ''}${!iso[4] ? '' : /z/i.test(iso[4]) ? 'Z' : iso[4].length === 3 ? iso[4] + ':00' : iso[4].replace(/^([+-]\d\d):?(\d\d)$/, '$1:$2')}`
    : s
  // no zone given → Date would assume local for date-times; say so
  const ms = Date.parse(t)
  if (isNaN(ms)) return null
  const hasZone = /(z|[+-]\d\d:?\d\d)$/i.test(t) || /\bGMT|UTC\b/i.test(t)
  return { ms, frac: iso?.[3] && iso[3].length > 3 ? iso[3].slice(0, 9) : undefined, how: (hasZone || /^\d{4}-\d\d-\d\d$/.test(t) ? 'date string' : 'date string (no zone → local time)') }
}

/** Offset of `tz` at `ms`, like +05:30. */
export function offsetOf(ms: number, tz: string): string {
  const n = new Intl.DateTimeFormat('en', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(ms).find((p) => p.type === 'timeZoneName')?.value ?? ''
  const m = n.match(/([+-])(\d\d)(?::?(\d\d))?/)
  return m ? `${m[1]}${m[2]}:${m[3] ?? '00'}` : '+00:00'
}

/** Wall-clock parts of `ms` in `tz`. */
function parts(ms: number, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(ms).map((x) => [x.type, x.value]))
  return { y: +p.year, mo: p.month, d: p.day, time: `${p.hour}:${p.minute}:${p.second}` }
}

/** Fraction-of-second digits: the input's own when finer than ms, else the ms. */
export const fracOf = (p: Parsed) => p.frac ?? String(((Math.round(p.ms) % 1000) + 1000) % 1000).padStart(3, '0')

/** ISO 8601 in `tz` with its numeric offset; `sep` ' ' gives the Python / Postgres form. */
export function isoIn(ms: number, tz: string, frac: string, sep = 'T'): string {
  const p = parts(ms, tz)
  return `${p.y}-${p.mo}-${p.d}${sep}${p.time}${frac ? '.' + frac : ''}${offsetOf(ms, tz)}`
}

/** Epoch in µs (6) or ns (9) as an exact digit string. */
export function epochExact(p: Parsed, digits: 6 | 9): string {
  const sec = Math.floor(Math.round(p.ms) / 1000)
  const f = fracOf(p).padEnd(9, '0').slice(0, digits)
  return sec < 0 ? String(BigInt(sec) * 10n ** BigInt(digits) + BigInt(f)) : String(sec) + f
}

/** ISO week (2026-W51) and day of year, for the date as seen in `tz`. */
export function weekOf(ms: number, tz: string): { week: string; day: number } {
  const p = parts(ms, tz)
  const t = Date.UTC(p.y, +p.mo - 1, +p.d)
  const day = (t - Date.UTC(p.y, 0, 0)) / 864e5
  const thu = new Date(t + (3 - ((new Date(t).getUTCDay() + 6) % 7)) * 864e5) // the Thursday of this week decides its year
  const wy = thu.getUTCFullYear()
  const week = 1 + Math.floor((thu.getTime() - Date.UTC(wy, 0, 1)) / 864e5 / 7)
  return { week: `${wy}-W${String(week).padStart(2, '0')}`, day }
}

/** Exact distance from now: '2d 3h 6m 12s ago'. */
export function exactly(ms: number, now = Date.now()): string {
  let a = Math.floor(Math.abs(ms - now) / 1000)
  if (!a) return 'now'
  const out: string[] = []
  for (const [u, n] of [[86400, 'd'], [3600, 'h'], [60, 'm'], [1, 's']] as const) {
    if (a >= u) out.push(Math.floor(a / u) + n)
    a %= u
  }
  return ms < now ? out.join(' ') + ' ago' : 'in ' + out.join(' ')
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
