/** Draggable dividers between side-by-side panes in every tool, wired from one place.
 *  ponytail: injected into `.split` / `.diff-inputs` containers by DOM instead of a component edit in
 *  19 tools; sizes persist per tool + divider index. Swap for a <Split> component if a tool needs more. */

const KEY = 'devbox.split'
const MIN = 160

let saved: Record<string, number> = {}
try {
  saved = JSON.parse(localStorage.getItem(KEY) || '{}')
} catch {}
const persist = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved))
  } catch {}
}

/** Size `prev` to `frac` of the container's width; `next` takes the rest. */
export function sizePair(prev: HTMLElement, next: HTMLElement, frac: number) {
  prev.style.flex = `0 0 ${(frac * 100).toFixed(2)}%`
  next.style.flex = '1 1 0'
}

/** Ensure each pane boundary inside `root` has a gutter; drop gutters whose panes went away. */
export function wire(root: HTMLElement) {
  for (const box of root.querySelectorAll<HTMLElement>('.split, .diff-inputs')) {
    const tool = box.closest<HTMLElement>('[data-tool]')?.dataset.tool ?? '?'
    for (const g of box.querySelectorAll<HTMLElement>(':scope > .gutter')) {
      if (!g.previousElementSibling?.classList.contains('pane') || !g.nextElementSibling?.classList.contains('pane')) g.remove()
    }
    const panes = [...box.children].filter((c): c is HTMLElement => c.classList.contains('pane'))
    panes.slice(1).forEach((pane, i) => {
      if (pane.previousElementSibling?.classList.contains('gutter')) return
      const g = document.createElement('div')
      g.className = 'gutter'
      g.setAttribute('role', 'separator')
      g.setAttribute('aria-orientation', 'vertical')
      g.setAttribute('aria-label', 'resize panes (double-click to reset)')
      g.tabIndex = 0
      g.dataset.key = `${tool}.${i}`
      pane.before(g)
      const f = saved[g.dataset.key]
      if (f) sizePair(panes[i], pane, f)
    })
  }
}

function pair(g: HTMLElement) {
  return [g.previousElementSibling as HTMLElement, g.nextElementSibling as HTMLElement] as const
}

/** Delegated drag / keyboard / reset handling for every gutter under `root`. Returns a cleanup. */
export function listen(root: HTMLElement) {
  const down = (e: PointerEvent) => {
    const g = (e.target as HTMLElement).closest<HTMLElement>('.gutter')
    if (!g) return
    e.preventDefault()
    const [prev, next] = pair(g)
    const a = prev.getBoundingClientRect(), b = next.getBoundingClientRect()
    const total = a.width + b.width
    g.classList.add('drag')
    document.body.classList.add('resizing')
    const move = (m: PointerEvent) => {
      const w = Math.min(total - MIN, Math.max(MIN, m.clientX - a.left))
      const f = w / g.parentElement!.clientWidth
      sizePair(prev, next, f)
      saved[g.dataset.key!] = f
    }
    const up = () => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      g.classList.remove('drag')
      document.body.classList.remove('resizing')
      persist()
    }
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
  }
  const reset = (e: MouseEvent) => {
    const g = (e.target as HTMLElement).closest<HTMLElement>('.gutter')
    if (!g) return
    const [prev, next] = pair(g)
    prev.style.flex = next.style.flex = ''
    delete saved[g.dataset.key!]
    persist()
  }
  const key = (e: KeyboardEvent) => {
    const g = (e.target as HTMLElement).closest<HTMLElement>('.gutter')
    if (!g || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
    e.preventDefault()
    const [prev, next] = pair(g)
    const W = g.parentElement!.clientWidth
    const f = Math.min(0.85, Math.max(0.15, prev.getBoundingClientRect().width / W + (e.key === 'ArrowLeft' ? -0.05 : 0.05)))
    sizePair(prev, next, f)
    saved[g.dataset.key!] = f
    persist()
  }
  root.addEventListener('pointerdown', down)
  root.addEventListener('dblclick', reset)
  root.addEventListener('keydown', key)
  return () => {
    root.removeEventListener('pointerdown', down)
    root.removeEventListener('dblclick', reset)
    root.removeEventListener('keydown', key)
  }
}
