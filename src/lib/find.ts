/** ⌘K ranking: name prefix > name word prefix > name substring > in-order letters of the name > desc substring. */
export function rank<T extends { name: string; desc: string; id: string }>(items: T[], q: string): T[] {
  const s = q.trim().toLowerCase()
  if (!s) return items
  const score = (t: T) => {
    const n = t.name.toLowerCase()
    if (n.startsWith(s) || t.id.startsWith(s)) return 5
    if (n.split(/[^a-z0-9]+/).some((w) => w.startsWith(s))) return 4
    if (n.includes(s)) return 3
    let k = 0
    for (const c of n) if (c === s[k]) k++
    if (k === s.length) return 2
    return t.desc.toLowerCase().includes(s) ? 1 : 0
  }
  return items
    .map((t, i) => ({ t, i, sc: score(t) }))
    .filter((x) => x.sc)
    .sort((a, b) => b.sc - a.sc || a.i - b.i)
    .map((x) => x.t)
}
