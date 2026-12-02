/** Copy text to the clipboard, with a fallback for non-secure contexts.
 *  Resolves to whether the copy succeeded. */
export function copy(text: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(() => resolve(true)).catch(() => fallback())
    } else {
      fallback()
    }
    function fallback() {
      try {
        const ta = document.createElement('textarea')
        ta.value = text
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.focus()
        ta.select()
        const ok = document.execCommand('copy')
        document.body.removeChild(ta)
        resolve(ok)
      } catch {
        resolve(false)
      }
    }
  })
}
