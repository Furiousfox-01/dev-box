/** Named inputs a tool keeps for good — unlike session.ts, which only restores the last one.
 *  No imports so scripts/saves.check.ts can run it in node. Stateless: every call re-reads the
 *  store, so two tools (or two tabs) never fight over a cached copy. */
const KEY = (tool: string) => 'devbox.saves.' + tool

let store: Storage | null = null
try {
  store = localStorage
} catch {}

function all(tool: string): Record<string, string> {
  try {
    const raw = store?.getItem(KEY(tool))
    const o = raw ? JSON.parse(raw) : {}
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {}
  } catch {
    return {}
  }
}

/** Saved names, newest first is not tracked — alphabetical keeps the list stable. */
export function list(tool: string): string[] {
  return Object.keys(all(tool)).sort((a, b) => a.localeCompare(b))
}

export function read(tool: string, name: string): string | undefined {
  return all(tool)[name]
}

/** Writes one save. Returns null on success, or why it failed. */
export function write(tool: string, name: string, text: string): string | null {
  const n = name.trim()
  if (!n) return 'name required'
  if (!store) return 'no storage in this browser'
  const next = { ...all(tool), [n]: text }
  try {
    store.setItem(KEY(tool), JSON.stringify(next))
    return null
  } catch {
    return 'storage full — delete a save first'
  }
}

export function remove(tool: string, name: string): void {
  const next = all(tool)
  delete next[name]
  try {
    store?.setItem(KEY(tool), JSON.stringify(next))
  } catch {}
}
