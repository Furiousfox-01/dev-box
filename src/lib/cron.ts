const NAMES_MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const NAMES_DOW = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const ALIASES: Record<string, string> = {
  '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *',
}

interface Field { raw: string; set: Set<number>; any: boolean }
export interface Cron { sec: Field; min: Field; hour: Field; dom: Field; mon: Field; dow: Field; hasSec: boolean }

const SPEC: [string, number, number, string[]?][] = [
  ['second', 0, 59], ['minute', 0, 59], ['hour', 0, 23], ['day of month', 1, 31], ['month', 1, 12, NAMES_MON], ['day of week', 0, 7, NAMES_DOW],
]

function field(raw: string, [name, lo, hi, names]: (typeof SPEC)[number], offset: number): Field {
  const set = new Set<number>()
  const num = (t: string) => {
    const i = names ? names.indexOf(t.toUpperCase()) : -1
    const n = i >= 0 ? i + offset : /^\d+$/.test(t) ? +t : NaN
    if (Number.isNaN(n) || n < lo || n > hi) throw new Error(`${name}: "${t}" is out of range ${lo}-${hi}`)
    return n
  }
  raw = raw.replace(/[A-Za-z]+/g, (t) => String(num(t))) // names -> numbers, so describe() sees one form
  for (const part of raw.split(',')) {
    const [range, stepS] = part.split('/')
    const step = stepS === undefined ? 1 : +stepS
    if (!Number.isInteger(step) || step < 1) throw new Error(`${name}: bad step "${stepS}"`)
    let a: number, b: number
    if (range === '*' || range === '?') [a, b] = [lo, name === 'day of week' ? 6 : hi]
    else if (range.includes('-')) {
      const [x, y] = range.split('-')
      ;[a, b] = [num(x), num(y)]
      if (a > b) throw new Error(`${name}: range ${range} runs backwards`)
    } else [a, b] = [num(range), stepS === undefined ? num(range) : hi]
    for (let i = a; i <= b; i += step) set.add(name === 'day of week' && i === 7 ? 0 : i)
  }
  return { raw, set, any: raw === '*' || raw === '?' }
}

export function parse(expr: string): Cron {
  const e = ALIASES[expr.trim().toLowerCase()] ?? expr.trim()
  const f = e.split(/\s+/)
  if (f.length !== 5 && f.length !== 6) throw new Error('expected 5 fields (min hour day month weekday), or 6 with leading seconds')
  const hasSec = f.length === 6
  const all = hasSec ? f : ['0', ...f]
  const [sec, min, hour, dom, mon, dow] = all.map((x, i) => field(x, SPEC[i], i === 4 ? 1 : 0))
  return { sec, min, hour, dom, mon, dow, hasSec }
}

/** The next `count` run times after `from`. Local time or UTC. */
// ponytail: local-time mode steps by wall clock, so runs inside a DST gap/overlap may shift an hour.
export function next(c: Cron, from: Date, count: number, utc: boolean): Date[] {
  const g = utc
    ? { y: (d: Date) => d.getUTCFullYear(), mo: (d: Date) => d.getUTCMonth(), d: (d: Date) => d.getUTCDate(), h: (d: Date) => d.getUTCHours(), mi: (d: Date) => d.getUTCMinutes(), s: (d: Date) => d.getUTCSeconds(), w: (d: Date) => d.getUTCDay(),
        mk: (y: number, mo: number, d: number, h: number, mi: number, s: number) => new Date(Date.UTC(y, mo, d, h, mi, s)) }
    : { y: (d: Date) => d.getFullYear(), mo: (d: Date) => d.getMonth(), d: (d: Date) => d.getDate(), h: (d: Date) => d.getHours(), mi: (d: Date) => d.getMinutes(), s: (d: Date) => d.getSeconds(), w: (d: Date) => d.getDay(),
        mk: (y: number, mo: number, d: number, h: number, mi: number, s: number) => new Date(y, mo, d, h, mi, s) }
  const out: Date[] = []
  let t = g.mk(g.y(from), g.mo(from), g.d(from), g.h(from), g.mi(from), g.s(from) + 1)
  // classic cron: when both day fields are restricted, either may match
  const dayOk = (d: Date) => {
    const a = c.dom.set.has(g.d(d)), b = c.dow.set.has(g.w(d))
    return c.dom.any || c.dow.any ? a && b : a || b
  }
  for (let guard = 0; out.length < count && guard < 200000; guard++) {
    const y = g.y(t), mo = g.mo(t)
    if (!c.mon.set.has(mo + 1)) t = g.mk(y, mo + 1, 1, 0, 0, 0)
    else if (!dayOk(t)) t = g.mk(y, mo, g.d(t) + 1, 0, 0, 0)
    else if (!c.hour.set.has(g.h(t))) t = g.mk(y, mo, g.d(t), g.h(t) + 1, 0, 0)
    else if (!c.min.set.has(g.mi(t))) t = g.mk(y, mo, g.d(t), g.h(t), g.mi(t) + 1, 0)
    else if (!c.sec.set.has(g.s(t))) t = g.mk(y, mo, g.d(t), g.h(t), g.mi(t), g.s(t) + 1)
    else {
      out.push(t)
      t = g.mk(y, mo, g.d(t), g.h(t), g.mi(t), g.s(t) + 1)
    }
  }
  return out
}

const pad = (n: number) => String(n).padStart(2, '0')
const list = (xs: string[]) => (xs.length < 3 ? xs.join(' and ') : xs.slice(0, -1).join(', ') + ' and ' + xs.at(-1))

/** Describe one field generically: "every 5 minutes", "minutes 1 through 5", "minute 3 and 9". */
function phrase(f: Field, unit: string, show: (n: number) => string = String): string {
  if (f.any) return `every ${unit}`
  const parts = f.raw.split(',').map((p) => {
    const [r, s] = p.split('/')
    const range = r === '*' ? '' : r.includes('-') ? r.split('-').map((x) => show(+x) || x).join(' through ') : show(+r) || r
    if (s) return r === '*' ? `every ${s} ${unit}s` : `every ${s} ${unit}s from ${range}${r.includes('-') ? '' : ' on'}`.replace(/ on$/, ' onward')
    return range
  })
  const plain = parts.every((p) => !p.startsWith('every'))
  return plain ? `${unit}${parts.length > 1 || parts[0].includes(' ') ? 's' : ''} ${list(parts)}` : list(parts)
}

export function describe(expr: string): string {
  const c = parse(expr)
  const single = (f: Field) => f.set.size === 1 && !f.raw.includes('/') && !f.raw.includes('-') && !f.raw.includes(',')
  let when: string
  if (c.min.any && c.hour.any) when = 'every minute'
  else if (single(c.min) && single(c.hour)) when = `at ${pad([...c.hour.set][0])}:${pad([...c.min.set][0])}`
  else if (c.hour.any && single(c.min)) when = [...c.min.set][0] === 0 ? 'every hour, on the hour' : `at minute ${[...c.min.set][0]} of every hour`
  else if (c.hour.set.size * c.min.set.size <= 6 && !c.hour.raw.includes('/') && !c.min.raw.includes('/') && !c.min.any && !c.hour.any)
    when = 'at ' + list([...c.hour.set].flatMap((h) => [...c.min.set].map((m) => `${pad(h)}:${pad(m)}`)))
  else when = `${phrase(c.min, 'minute')}, ${c.hour.any ? 'every hour' : phrase(c.hour, 'hour')}`
  if (c.hasSec && !(c.sec.set.size === 1 && c.sec.set.has(0))) when = `${phrase(c.sec, 'second')}, ${when}`
  const days: string[] = []
  if (!c.dom.any) days.push('on day ' + phrase(c.dom, 'day').replace(/^days? /, '') + ' of the month')
  if (!c.dow.any) days.push('on ' + phrase(c.dow, 'day', (n) => DOW[n % 7]).replace(/^days? /, ''))
  const months = c.mon.any ? '' : ' in ' + phrase(c.mon, 'month', (n) => MON[n - 1]).replace(/^months? /, '')
  const joiner = !c.dom.any && !c.dow.any ? ' or ' : ' '
  const text = [when, days.join(joiner) + months].join(' ').trim()
  return text[0].toUpperCase() + text.slice(1)
}
