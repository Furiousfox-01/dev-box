/** HTML → Markdown by walking a DOMParser tree (browser only). Scripts/styles/head are dropped. */

const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'HEAD', 'TEMPLATE', 'IFRAME', 'SVG', 'CANVAS', 'OBJECT', 'EMBED'])
const BLOCK = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'NAV', 'ASIDE', 'FIGURE', 'FIGCAPTION', 'ADDRESS', 'DETAILS', 'SUMMARY', 'DL', 'DD', 'DT', 'FORM', 'FIELDSET'])

export function htmlToMarkdown(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const fences: string[] = [] // code blocks are parked here so whitespace cleanup can't touch them

  const kids = (n: Node) => Array.from(n.childNodes).map(walk).join('')
  const block = (s: string) => '\n\n' + s.trim() + '\n\n'
  const wrap = (mark: string, inner: string) => {
    const t = inner.trim()
    if (!t) return inner
    const lead = inner.match(/^\s*/)![0] && ' ',
      trail = inner.match(/\s*$/)![0] && ' '
    return lead + mark + t + mark + trail
  }
  const ticks = (s: string) => {
    const run = Math.max(0, ...(s.match(/`+/g) ?? []).map((x) => x.length))
    const f = '`'.repeat(run + 1)
    return f + (s.startsWith('`') || s.endsWith('`') ? ' ' + s + ' ' : s) + f
  }
  const cellText = (n: Node) => kids(n).replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|').trim()

  function list(el: Element): string {
    const ordered = el.tagName === 'OL'
    let i = +(el.getAttribute('start') ?? 1)
    const items = Array.from(el.children)
      .filter((c) => c.tagName === 'LI')
      .map((li) => {
        const mark = ordered ? `${i++}. ` : '- '
        const lines = kids(li).trim().split('\n')
        return mark + lines[0] + lines.slice(1).map((l) => (l.trim() ? '\n' + ' '.repeat(mark.length) + l : '\n')).join('')
      })
    // nested lists stay tight; top-level lists are separated like blocks
    return el.parentElement?.tagName === 'LI' ? '\n' + items.join('\n') + '\n' : block(items.join('\n'))
  }

  function table(el: Element): string {
    const rows = Array.from(el.querySelectorAll('tr')).map((tr) => Array.from(tr.children).filter((c) => c.tagName === 'TH' || c.tagName === 'TD').map(cellText))
    if (!rows.length) return ''
    const n = Math.max(...rows.map((r) => r.length))
    const line = (r: string[]) => '| ' + Array.from({ length: n }, (_, i) => r[i] ?? '').join(' | ') + ' |'
    return block([line(rows[0]), '|' + ' --- |'.repeat(n), ...rows.slice(1).map(line)].join('\n'))
  }

  function walk(node: Node): string {
    if (node.nodeType === 3) return (node.textContent ?? '').replace(/\s+/g, ' ').replace(/([\\`*[\]])/g, '\\$1')
    if (node.nodeType !== 1) return ''
    const el = node as Element
    const tag = el.tagName
    if (SKIP.has(tag.toUpperCase())) return ''
    if (/^H[1-6]$/.test(tag)) return block('#'.repeat(+tag[1]) + ' ' + kids(el).replace(/\s*\n\s*/g, ' ').trim())
    // <div class="mermaid"> holds diagram source as text: keep it as a fence, not a mangled paragraph
    if (tag === 'DIV' && /\bmermaid\b/.test(el.className)) {
      fences.push('```mermaid\n' + (el.textContent ?? '').trim() + '\n```')
      return block('\u0000' + (fences.length - 1) + '\u0000')
    }
    switch (tag) {
      case 'BR':
        return '  \n'
      case 'HR':
        return '\n\n---\n\n'
      case 'STRONG':
      case 'B':
        return wrap('**', kids(el))
      case 'EM':
      case 'I':
        return wrap('_', kids(el))
      case 'DEL':
      case 'S':
      case 'STRIKE':
        return wrap('~~', kids(el))
      case 'DT':
        return block(wrap('**', kids(el)))
      case 'KBD':
      case 'CODE':
        return ticks(el.textContent ?? '')
      case 'PRE': {
        const code = el.querySelector('code')
        const lang = ((code?.className + ' ' + el.className).match(/(?:language|lang)-([\w+#-]+)/)?.[1]) ?? (/\bmermaid\b/.test(el.className + ' ' + (code?.className ?? '')) ? 'mermaid' : '')
        const text = (el.textContent ?? '').replace(/\n$/, '')
        const f = '`'.repeat(Math.max(3, ...(text.match(/`+/g) ?? []).map((x) => x.length + 1)))
        fences.push(f + lang + '\n' + text + '\n' + f)
        return block('\u0000' + (fences.length - 1) + '\u0000')
      }
      case 'A': {
        const href = el.getAttribute('href')
        const inner = kids(el)
        if (!href || !inner.trim()) return inner
        const title = el.getAttribute('title')
        return `[${inner.trim()}](${href.replace(/ /g, '%20').replace(/\)/g, '%29')}${title ? ` "${title.replace(/"/g, '\\"')}"` : ''})`
      }
      case 'IMG': {
        const src = el.getAttribute('src')
        return src ? `![${(el.getAttribute('alt') ?? '').replace(/[[\]]/g, '')}](${src.replace(/ /g, '%20')})` : ''
      }
      case 'UL':
      case 'OL':
        return list(el)
      case 'BLOCKQUOTE':
        return block(kids(el).trim().split('\n').map((l) => ('> ' + l).trimEnd()).join('\n'))
      case 'TABLE':
        return table(el)
      case 'INPUT':
        return el.getAttribute('type') === 'checkbox' ? ((el as HTMLInputElement).checked ? '[x] ' : '[ ] ') : ''
      default:
        return BLOCK.has(tag) ? block(kids(el)) : kids(el)
    }
  }

  const md = kids(doc.body)
    .replace(/^[ \t]+$/gm, '')
    .replace(/(\S) $/gm, '$1') // single stray space; a deliberate line break keeps its two
    .replace(/^ (?=\S)/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return md.replace(/\u0000(\d+)\u0000/g, (_, i) => fences[+i]) + '\n'
}
