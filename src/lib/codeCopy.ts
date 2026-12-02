import { copy } from './clipboard'
import { show } from './toast.svelte'

/** Svelte action: a "copy" button on every rendered code block inside the node (in-app only;
 *  exported pages stay script-free). Re-scans whenever the rendered HTML changes. */
export function codeCopy(node: HTMLElement, _html?: string) {
  const add = () => {
    for (const pre of node.querySelectorAll<HTMLElement>('pre.md-code')) {
      if (pre.querySelector('.code-copy')) continue
      const b = document.createElement('button')
      b.className = 'code-copy'
      b.type = 'button'
      b.textContent = 'copy'
      pre.append(b)
    }
  }
  const click = async (e: MouseEvent) => {
    const b = (e.target as HTMLElement).closest('.code-copy')
    if (!b) return
    const code = b.parentElement?.querySelector('code')?.textContent ?? ''
    if (await copy(code)) show('code copied')
  }
  add()
  node.addEventListener('click', click)
  return {
    update: () => queueMicrotask(add),
    destroy: () => node.removeEventListener('click', click),
  }
}
