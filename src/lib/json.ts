/** Pure helpers for the JSON tool. */

const atEnd = (m: string) => /end of JSON|Unterminated|Unexpected end/i.test(m)

/** Index of the first character that makes `text` invalid. Newer V8 omits "at position N" from most
 *  messages, so find it by bisecting prefixes: a valid prefix only ever fails at its own end. */
function locate(text: string): number {
  const bad = (k: number) => {
    try {
      JSON.parse(text.slice(0, k))
      return false
    } catch (e) {
      const msg = e instanceof Error ? e.message : ''
      const at = msg.match(/position (\d+)/)
      // "Expected ':' after property name at position k" on a k-char prefix just means it is incomplete
      return !atEnd(msg) && !(at && +at[1] >= k)
    }
  }
  if (!bad(text.length)) return text.length // truncated rather than wrong
  let lo = 0,
    hi = text.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (bad(mid)) hi = mid
    else lo = mid + 1
  }
  return Math.max(0, hi - 1)
}

/** Turn a JSON.parse error into "message (line L, col C)". */
export function describeError(e: unknown, text: string): string {
  const raw = e instanceof Error ? e.message : String(e)
  const m = raw.match(/position (\d+)/)
  const pos = m ? +m[1] : locate(text)
  const msg = raw.replace(/ in JSON at position \d+.*$/s, '').replace(/,? ".*" is not valid JSON$/s, '').replace(/ is not valid JSON$/, '')
  const before = text.slice(0, pos).split('\n')
  return `${msg} (line ${before.length}, col ${before[before.length - 1].length + 1})`
}

export function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys)
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.keys(v as object)
        .sort()
        .map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]),
    )
  }
  return v
}

/** Syntax-highlight JSON.stringify output. Gaps between tokens hold only structure chars, so no escaping needed. */
export function colorize(text: string): string {
  const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)
  return text.replace(/("(?:\\.|[^\\"])*")(\s*:)?|\b(true|false)\b|\bnull\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, (m, str, colon, bool) =>
    str ? (colon ? `<span class="jk">${esc(str)}</span>${colon}` : `<span class="js">${esc(str)}</span>`) : bool ? `<span class="jb">${m}</span>` : m === 'null' ? `<span class="jnull">null</span>` : `<span class="jn">${m}</span>`,
  )
}

export function stats(v: unknown): { keys: number; depth: number } {
  let keys = 0
  const walk = (x: unknown): number => {
    if (x && typeof x === 'object') {
      const kids = Array.isArray(x) ? x : Object.values(x)
      if (!Array.isArray(x)) keys += kids.length
      let d = 0 // a loop, not Math.max(...kids): spreading 100k+ items overflows the stack
      for (const k of kids) d = Math.max(d, walk(k))
      return 1 + d
    }
    return 0
  }
  const depth = walk(v) // before reading keys: walk() is what counts them
  return { keys, depth }
}

/** Integer literals outside strings that exceed 2^53, which JSON.parse silently rounds. */
export function unsafeNumbers(text: string): string[] {
  const out: string[] = []
  for (const m of text.matchAll(/"(?:\\.|[^\\"])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g)) {
    const t = m[0]
    if (t[0] !== '"' && /^-?\d+$/.test(t) && !Number.isSafeInteger(Number(t))) out.push(t)
  }
  return out
}
