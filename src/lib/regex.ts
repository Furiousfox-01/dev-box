export interface Match {
  index: number
  text: string
  groups: (string | undefined)[]
  named: Record<string, string>
}

export type Run = { ok: true; matches: Match[]; truncated: boolean } | { ok: false; err: string }

const LIMIT = 2000

// ponytail: runs on the main thread, so a catastrophic pattern like (a+)+$ can freeze the tab. Move to a Worker with a timeout if that bites.
export function run(pattern: string, flags: string, text: string): Run {
  if (!pattern) return { ok: true, matches: [], truncated: false }
  let re: RegExp
  try {
    re = new RegExp(pattern, flags.includes('g') ? flags : flags + 'g') // matchAll needs g; the user's own g only affects replace
  } catch (e) {
    return { ok: false, err: e instanceof Error ? e.message : String(e) }
  }
  const matches: Match[] = []
  for (const m of text.matchAll(re)) {
    if (matches.length >= LIMIT) return { ok: true, matches, truncated: true }
    matches.push({ index: m.index!, text: m[0], groups: m.slice(1), named: { ...m.groups } })
  }
  return { ok: true, matches, truncated: false }
}

export function replace(pattern: string, flags: string, text: string, rep: string): string {
  try {
    return text.replace(new RegExp(pattern, flags), rep)
  } catch (e) {
    return e instanceof Error ? e.message : String(e)
  }
}

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

/** Text as HTML with each match in <mark>; alternating classes so adjacent matches stay distinguishable. */
export function highlight(text: string, matches: Match[]): string {
  let out = ''
  let at = 0
  matches.forEach((m, i) => {
    if (!m.text) return // empty matches have nothing to colour
    out += esc(text.slice(at, m.index)) + `<mark class="m${i % 2}">${esc(m.text)}</mark>`
    at = m.index + m.text.length
  })
  return out + esc(text.slice(at)) + '\n'
}
