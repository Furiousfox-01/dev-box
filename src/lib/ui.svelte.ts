/** App-wide UI state other components react to (App owns the theme write). */
export const ui = $state({
  theme: 'dark' as 'dark' | 'light',
  /** text handed to a tool (paste-anywhere, "open in JWT" from Logs); the target tool takes it */
  inbox: null as { tool: string; text: string } | null,
})

/** Hand `text` to tool `id` and open it. */
export function send(id: string, text: string) {
  ui.inbox = { tool: id, text }
  location.hash = id
}

/** In a tool: `$effect(() => { const t = take('jwt'); if (t !== null) token = t })` */
export function take(id: string): string | null {
  const m = ui.inbox
  if (!m || m.tool !== id) return null
  ui.inbox = null
  return m.text
}
