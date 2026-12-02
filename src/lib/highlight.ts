/** Code highlighting for rendered Markdown: highlight.js core plus the languages devbox's owner reads
 *  (Haskell for Euler, the JVM/TS/Go/Python family, shell, SQL, config formats). Bundled, so offline. */
import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import css from 'highlight.js/lib/languages/css'
import diff from 'highlight.js/lib/languages/diff'
import dockerfile from 'highlight.js/lib/languages/dockerfile'
import go from 'highlight.js/lib/languages/go'
import haskell from 'highlight.js/lib/languages/haskell'
import ini from 'highlight.js/lib/languages/ini'
import java from 'highlight.js/lib/languages/java'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import kotlin from 'highlight.js/lib/languages/kotlin'
import markdown from 'highlight.js/lib/languages/markdown'
import python from 'highlight.js/lib/languages/python'
import rust from 'highlight.js/lib/languages/rust'
import shell from 'highlight.js/lib/languages/shell'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'

const langs = { bash, css, diff, dockerfile, go, haskell, ini, java, javascript, json, kotlin, markdown, python, rust, shell, sql, typescript, xml, yaml }
for (const [name, def] of Object.entries(langs)) hljs.registerLanguage(name, def)
hljs.registerAliases(['sh', 'zsh', 'console'], { languageName: 'bash' })
hljs.registerAliases(['hs'], { languageName: 'haskell' })
hljs.registerAliases(['toml'], { languageName: 'ini' })

/** Highlighted HTML for `code` (raw source). No language → auto-detect across the registered set;
 *  an unknown one, or text/plaintext → escaped plain text. */
export function highlight(code: string, lang: string): string {
  const l = lang.toLowerCase().split(/\s+/)[0]
  try {
    if (l && hljs.getLanguage(l)) return hljs.highlight(code, { language: l, ignoreIllegals: true }).value
    if (!l) return hljs.highlightAuto(code).value
  } catch {}
  return code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
