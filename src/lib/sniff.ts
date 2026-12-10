/** Guess which tool a pasted blob belongs to. null when unsure. No DOM (node-checkable). */
import { fromB64, toText } from './codec.ts'
import { parse as parseCron } from './cron.ts'

export type Sniffed = { tool: string; label: string }

const isObj = (s: string) => {
  if (!/^\s*\{/.test(s)) return false
  try {
    return typeof JSON.parse(s) === 'object'
  } catch {
    return false
  }
}

const LEVEL = /\b(TRACE|DEBUG|INFO|WARN|WARNING|ERROR|FATAL)\b/

export function sniff(text: string): Sniffed | null {
  const s = text.trim()
  if (!s) return null

  if (/^-----BEGIN [A-Z0-9 ]*(KEY|CERTIFICATE)-----/.test(s)) return { tool: 'keys', label: 'PEM key' }

  if (/^(bearer\s+)?eyJ[\w-]*\.[\w-]+\.[\w-]*$/i.test(s)) return { tool: 'jwt', label: 'JWT' }

  const lines = s.split(/\r?\n/).filter((l) => l.trim())
  if (lines.length >= 2) {
    // ponytail: "most" = more than half; a multi-line pretty-printed object fails per-line parse, so it falls to json
    if (lines.filter(isObj).length * 2 > lines.length) return { tool: 'logs', label: 'NDJSON logs' }
    if (lines.filter((l) => LEVEL.test(l)).length * 2 > lines.length) return { tool: 'logs', label: 'log lines' }
  }

  if (/^[[{]/.test(s)) {
    try {
      JSON.parse(s)
      return { tool: 'json', label: 'JSON' }
    } catch {}
  }

  if (/^(\d{10}|\d{13}|\d{16}|\d{19})$/.test(s)) return { tool: 'time', label: 'epoch' }
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i.test(s) && !isNaN(Date.parse(s.replace(' ', 'T'))))
    return { tool: 'time', label: 'date-time' }

  if (/^https?:\/\/\S+$/i.test(s)) return { tool: 'url', label: 'URL' }
  if (/^\??[\w.-]+=[^\s&]*(&[\w.-]+=[^\s&]*)*$/.test(s) && /%[0-9a-f]{2}/i.test(s)) return { tool: 'url', label: 'query string' }

  const f = s.split(/\s+/)
  if ((f.length === 5 || f.length === 6) && f.every((x) => /^[\d*/,?LW#-]+$|^[a-z]{3}(-[a-z]{3})?$/i.test(x)) && /[\d*]/.test(s)) {
    try {
      parseCron(s)
      return { tool: 'cron', label: 'cron' }
    } catch {}
  }

  if (/^(select\s+(distinct\s+)?([\w.*"`()]+(\s+as\s+\w+)?\s*,\s*)*[\w.*"`()]+(\s+as\s+\w+)?\s+from\s|select\s[\s\S]*\bfrom\s+[\w."`]+[\s\S]*\b(where|join|group\s+by|order\s+by|limit)\b|select\s+[\d'*]|insert\s+into\s|update\s+\S+\s+set\s|delete\s+from\s|with\s+\w+\s+as\s*\(|create\s+(table|index|view|unique|or)\s)/i.test(s))
    return { tool: 'sql', label: 'SQL' }

  if (s.length >= 16 && /^[A-Za-z0-9+/_-]+={0,2}$/.test(s) && /[\d+/_=-]|[A-Z].*[a-z]|[a-z].*[A-Z]/.test(s)) {
    try {
      const t = toText(fromB64(s))
      if (t && t.length && [...t].filter((c) => c >= ' ' || '\n\r\t'.includes(c)).length / [...t].length >= 0.9)
        return { tool: 'codec', label: 'base64' }
    } catch {}
  }

  return null
}
