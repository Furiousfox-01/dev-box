
import { highlight } from './highlight.ts'

/** Self-contained Markdown → HTML renderer (no external libraries).
 *  Supports headings, emphasis, inline code, fenced code, nested lists,
 *  tables, blockquotes, links, images and horizontal rules, plus GitHub extras:
 *  ==highlight==, task lists, > [!NOTE] callouts, and highlighted fenced code. */
export function markdownToHtml(src: string): string {
  src = String(src).replace(/\r\n?/g, '\n')
  const esc = (t: string) =>
    t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

  // pull out fenced code blocks first so their contents are untouched
  const fences: { lang: string; code: string }[] = []
  src = src.replace(/```([^\n]*)\n([\s\S]*?)```/g, (_m, lang, code) => {
    fences.push({ lang: String(lang).trim(), code })
    return '\u0000' + (fences.length - 1) + '\u0000'
  })

  function emph(t: string): string {
    return t
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/__([^_]+)__/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
      .replace(/(^|[^_A-Za-z0-9])_([^_\n]+)_(?![A-Za-z0-9])/g, '$1<em>$2</em>')
      .replace(/~~([^~]+)~~/g, '<del>$1</del>')
      .replace(/==([^=\n]+)==/g, '<mark>$1</mark>')
  }
  // block script-capable URLs (input is already HTML-escaped, so entity tricks can't form a scheme)
  const safeUrl = (u: string) => (/^(javascript|vbscript|data:(?!image\/(png|jpe?g|gif|webp);))/i.test(u) ? '#' : u)
  function inline(s: string): string {
    const holds: string[] = []
    const hold = (h: string) => {
      holds.push(h)
      return '\u0001' + (holds.length - 1) + '\u0001'
    }
    s = s.replace(/`([^`]+)`/g, (_m, c) => hold('<code>' + c + '</code>'))
    s = s.replace(
      /!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g,
      (_m, alt, url, t) => hold('<img src="' + safeUrl(url) + '" alt="' + alt + '"' + (t ? ' title="' + t + '"' : '') + '>'),
    )
    s = s.replace(
      /\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g,
      (_m, txt, url, t) =>
        hold('<a href="' + safeUrl(url) + '"' + (t ? ' title="' + t + '"' : '') + ' target="_blank" rel="noopener">' + emph(txt) + '</a>'),
    )
    s = emph(s)
    s = s.replace(/\u0001(\d+)\u0001/g, (_m, i) => holds[+i])
    return s
  }

  const isItem = (l: string) => /^\s*([-*+]|\d+\.)\s+/.test(l)
  const isHr = (l: string) => /^\s*([-*_])(\s*\1){2,}\s*$/.test(l)

  function renderList(itemLines: string[]): string {
    const items = itemLines.map((l) => {
      const m = l.match(/^(\s*)([-*+]|\d+\.)\s+([\s\S]*)$/)!
      return { indent: m[1].replace(/\t/g, '  ').length, ordered: /^\d/.test(m[2]), text: m[3] }
    })
    let html = ''
    const stack: { tag: string; indent: number }[] = []
    items.forEach((it) => {
      const tag = it.ordered ? 'ol' : 'ul'
      if (!stack.length) {
        html += '<' + tag + '>'
        stack.push({ tag, indent: it.indent })
      } else if (it.indent > stack[stack.length - 1].indent) {
        html += '<' + tag + '>'
        stack.push({ tag, indent: it.indent })
      } else {
        while (stack.length > 1 && it.indent < stack[stack.length - 1].indent)
          html += '</li></' + stack.pop()!.tag + '>'
        html += '</li>'
      }
      const task = it.text.match(/^\[([ xX])\]\s+([\s\S]*)$/)
      html += task
        ? '<li class="md-task"><input type="checkbox" disabled' + (task[1] === ' ' ? '' : ' checked') + '> ' + inline(esc(task[2]))
        : '<li>' + inline(esc(it.text))
    })
    while (stack.length) html += '</li></' + stack.pop()!.tag + '>'
    return html
  }

  function processBlocks(text: string): string {
    const lines = text.split('\n')
    let html = ''
    let i = 0
    while (i < lines.length) {
      const line = lines[i]
      const fm = line.match(/^\u0000(\d+)\u0000\s*$/)
      if (fm) {
        const f = fences[+fm[1]]
        html +=
          '<pre class="md-code"' +
          (f.lang ? ' data-lang="' + esc(f.lang) + '"' : '') +
          '><code class="hljs">' +
          highlight(f.code.replace(/\n$/, ''), f.lang) +
          '</code></pre>'
        i++
        continue
      }
      if (/^\s*$/.test(line)) {
        i++
        continue
      }
      const h = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/)
      if (h) {
        const lv = h[1].length
        html += '<h' + lv + '>' + inline(esc(h[2])) + '</h' + lv + '>'
        i++
        continue
      }
      if (isHr(line)) {
        html += '<hr>'
        i++
        continue
      }
      if (/^\s*>/.test(line)) {
        const buf: string[] = []
        while (i < lines.length && /^\s*>/.test(lines[i])) {
          buf.push(lines[i].replace(/^\s*>\s?/, ''))
          i++
        }
        const call = buf[0].match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i)
        if (call) {
          const kind = call[1].toLowerCase()
          html += '<div class="md-callout md-' + kind + '"><p class="md-callout-title">' + kind[0].toUpperCase() + kind.slice(1) + '</p>' + processBlocks(buf.slice(1).join('\n')) + '</div>'
        } else html += '<blockquote>' + processBlocks(buf.join('\n')) + '</blockquote>'
        continue
      }
      if (
        line.includes('|') &&
        i + 1 < lines.length &&
        /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)+\|?\s*$/.test(lines[i + 1])
      ) {
        const row = (l: string) =>
          l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())
        const head = row(line)
        const aligns = row(lines[i + 1]).map((c) => {
          const L = /^:/.test(c),
            R = /:$/.test(c)
          return L && R ? 'center' : R ? 'right' : L ? 'left' : ''
        })
        i += 2
        let t =
          '<table><thead><tr>' +
          head
            .map((c, ci) => '<th' + (aligns[ci] ? ' style="text-align:' + aligns[ci] + '"' : '') + '>' + inline(esc(c)) + '</th>')
            .join('') +
          '</tr></thead><tbody>'
        while (i < lines.length && lines[i].includes('|') && !/^\s*$/.test(lines[i])) {
          const r = row(lines[i])
          t +=
            '<tr>' +
            head
              .map((_c, ci) => '<td' + (aligns[ci] ? ' style="text-align:' + aligns[ci] + '"' : '') + '>' + inline(esc(r[ci] || '')) + '</td>')
              .join('') +
            '</tr>'
          i++
        }
        html += t + '</tbody></table>'
        continue
      }
      if (isItem(line)) {
        const buf: string[] = []
        while (i < lines.length && isItem(lines[i])) {
          buf.push(lines[i])
          i++
        }
        html += renderList(buf)
        continue
      }
      const buf: string[] = []
      while (
        i < lines.length &&
        !/^\s*$/.test(lines[i]) &&
        !/^\u0000\d+\u0000\s*$/.test(lines[i]) &&
        !/^#{1,6}\s/.test(lines[i]) &&
        !/^\s*>/.test(lines[i]) &&
        !isItem(lines[i]) &&
        !isHr(lines[i])
      ) {
        buf.push(lines[i])
        i++
      }
      html += '<p>' + inline(esc(buf.join('\n'))).replace(/\n/g, '<br>\n') + '</p>'
    }
    return html
  }
  return processBlocks(src)
}
