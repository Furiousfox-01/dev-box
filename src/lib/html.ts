/** HTML-escape a string for safe insertion as text content. */
export const H = (s: unknown): string =>
  String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string),
  )

/** Pretty-print a JS value as syntax-highlighted JSON HTML. */
export function prettyJson(obj: unknown, indent = 0): string {
  const pad = '  '.repeat(indent)
  const pad2 = '  '.repeat(indent + 1)
  if (obj === null) return '<span class="jnull">null</span>'
  if (typeof obj === 'string') return '<span class="js">"' + H(obj) + '"</span>'
  if (typeof obj === 'number') return '<span class="jn">' + obj + '</span>'
  if (typeof obj === 'boolean') return '<span class="jb">' + obj + '</span>'
  if (Array.isArray(obj)) {
    if (!obj.length) return '[]'
    return '[\n' + obj.map((v) => pad2 + prettyJson(v, indent + 1)).join(',\n') + '\n' + pad + ']'
  }
  if (typeof obj === 'object') {
    const ks = Object.keys(obj as object)
    if (!ks.length) return '{}'
    return (
      '{\n' +
      ks
        .map(
          (k) =>
            pad2 + '<span class="jk">"' + H(k) + '"</span>: ' + prettyJson((obj as any)[k], indent + 1),
        )
        .join(',\n') +
      '\n' +
      pad +
      '}'
    )
  }
  return H(String(obj))
}
