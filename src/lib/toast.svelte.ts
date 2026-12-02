/** One status toast at a time, optionally with an undo. */
export const toast = $state({ msg: '', undo: null as null | (() => void), label: 'undo', n: 0 })

let timer: ReturnType<typeof setTimeout> | undefined
export function show(msg: string, undo: (() => void) | null = null, ms = 6000, label = 'undo') {
  toast.msg = msg
  toast.label = label
  toast.undo = undo
  toast.n++
  clearTimeout(timer)
  timer = setTimeout(() => {
    toast.msg = ''
    toast.undo = null
  }, ms)
}

/** clear with undo: `text = cleared(text, (v) => (text = v))`. Nothing typed is lost to a misclick. */
export function cleared(prev: string, set: (v: string) => void): string {
  if (prev) show('input cleared', () => set(prev))
  return ''
}
