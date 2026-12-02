/** Autosaved tool state in localStorage. No imports so scripts/session.check.ts can run it in node.
 *  Flow: App calls restore() before any tool mounts and offers "start fresh" (reset) in a toast. */
const KEY = 'devbox.session'
const MAX = 4_000_000 // ponytail: localStorage ~5MB; move to IndexedDB if logs routinely exceed this

type Snap = { at: number; tools: Record<string, Record<string, unknown>> }

let store: Storage | null = null
try {
  store = localStorage
} catch {}

let snap: Snap | null = null
try {
  const raw = store?.getItem(KEY)
  if (raw) snap = JSON.parse(raw)
} catch {}

let live: Snap['tools'] = {}
let accepted = false
let frozen = false
let timer: ReturnType<typeof setTimeout> | undefined
let warn: (names: string[]) => void = () => {}
let saved: (at: number) => void = () => {}

// ponytail: "typed input" = a string of 16+ chars; view/theme/format settings are short names. Per-tool input keys if this misfires.
const hasContent = (o: Record<string, unknown>) => Object.values(o).some((v) => typeof v === 'string' && v.trim().length >= 16)

/** Summary for the restored-session toast, or null when there is nothing worth restoring. */
export function meta(): { at: number; names: string[]; bytes: number } | null {
  if (!snap) return null
  const names = Object.keys(snap.tools).filter((k) => hasContent(snap!.tools[k]))
  return names.length ? { at: snap.at, names, bytes: JSON.stringify(snap.tools).length } : null
}

export function restore() {
  live = snap ? { ...snap.tools } : {}
  accepted = true
}

/** Drop the saved session and stop saving until the page reloads. */
export function reset() {
  frozen = true
  discard()
}

export function discard() {
  live = {}
  snap = null
  try {
    store?.removeItem(KEY)
  } catch {}
}

/** Saved state for one tool; only available after restore(). */
export function restored<T extends Record<string, unknown>>(id: string): Partial<T> | undefined {
  return accepted ? (live[id] as Partial<T> | undefined) : undefined
}

/** App registers a callback for tools dropped because the session outgrew the quota. */
export function onDropped(fn: (names: string[]) => void) {
  warn = fn
}

/** App shows "autosaved Ns ago" from this. */
export function onSaved(fn: (at: number) => void) {
  saved = fn
}

export function flush() {
  clearTimeout(timer)
  if (frozen) return
  const tools = { ...live }
  const dropped: string[] = []
  // drop the largest tool until the write fits: our size cap, or the browser's own quota (setItem throws)
  for (;;) {
    const text = JSON.stringify({ at: Date.now(), tools })
    if (text.length <= MAX) {
      try {
        store?.setItem(KEY, text)
        saved(Date.now())
        break
      } catch {}
    }
    const big = Object.keys(tools).sort((a, b) => JSON.stringify(tools[b]).length - JSON.stringify(tools[a]).length)[0]
    if (!big) break
    delete tools[big]
    dropped.push(big)
  }
  warn(dropped)
}

/** Record a tool's state (pass a $state.snapshot so deep reads happen inside the caller's $effect). */
export function track(id: string, data: Record<string, unknown>) {
  live[id] = data
  clearTimeout(timer)
  timer = setTimeout(flush, 400)
}

if (typeof addEventListener === 'function') {
  addEventListener('pagehide', () => {
    if (Object.keys(live).length) flush()
  })
}
