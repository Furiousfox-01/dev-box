/** Byte-level codecs for Base64 / Hex and JWT decoding. No imports (node-checkable). */

export type Kind = 'text' | 'base64' | 'hex'

const enc = new TextEncoder()

export function toB64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

/** Peel what base64 usually arrives wrapped in: quotes, a data: URL, JSON `\/` or `\n` escapes, %-encoding. */
export function unwrap(s: string): string {
  let t = s.trim().replace(/^(['"`])([\s\S]*)\1,?$/, '$2').replace(/^data:[^,]*;base64,/i, '')
  t = t.replace(/\\[rn]/g, '').replace(/\\\//g, '/')
  if (/%[0-9a-f]{2}/i.test(t)) try { t = decodeURIComponent(t) } catch {}
  return t
}

/** Accepts standard or url-safe base64, with or without padding and whitespace, wrapped or not (see unwrap). */
export function fromB64(s: string): Uint8Array {
  let t = unwrap(s).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/')
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(t) || t.length % 4 === 1) throw new Error('not valid base64')
  t += '='.repeat((4 - (t.length % 4)) % 4)
  return Uint8Array.from(atob(t), (c) => c.charCodeAt(0))
}

export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')

export function fromHex(s: string): Uint8Array {
  const t = s.replace(/0x|[\s:,-]/gi, '')
  if (!/^[0-9a-f]*$/i.test(t) || t.length % 2) throw new Error('not valid hex (need an even number of hex digits)')
  return Uint8Array.from(t.match(/../g) ?? [], (h) => parseInt(h, 16))
}

export const b64url = (b64: string) => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** Best guess at what a paste is: hex, base64 (url-safe or not), else text. */
export function detect(input: string): { kind: Kind; label: string } {
  const t = unwrap(input).replace(/\s+/g, '')
  if (/^(0x)?([0-9a-f]{2}[:-]?)+$/i.test(t) && (/[:-]|^0x/i.test(t) || (/\d/.test(t) && t.length >= 8)))
    return { kind: 'hex', label: 'hex' }
  if (t.length >= 4 && /^[A-Za-z0-9+/_-]+={0,2}$/.test(t)) {
    try {
      const b = fromB64(t)
      const txt = toText(b)
      const printable = txt !== null && [...txt].every((c) => c >= ' ' || '\n\r\t'.includes(c))
      // short words like "test" are valid base64 too: trust it only if it decodes to clean text or is long and mixed
      if (printable || (t.length >= 16 && /[\d+/_-]|[A-Z].*[a-z]|[a-z].*[A-Z]/.test(t)))
        return { kind: 'base64', label: /[-_]/.test(t) ? 'base64url' : 'base64' }
    } catch {}
  }
  return { kind: 'text', label: 'text' }
}

export function toBytes(input: string, kind: Kind): Uint8Array {
  return kind === 'text' ? enc.encode(input) : kind === 'base64' ? fromB64(input) : fromHex(input)
}

/** UTF-8 text, or null when the bytes are not valid UTF-8. */
export function toText(b: Uint8Array): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b)
  } catch {
    return null
  }
}

export interface Jwt {
  header: unknown
  payload: unknown
  signature: string
  /** seconds-epoch claims found in the payload */
  claims: { name: string; at: number }[]
}

export function decodeJwt(token: string): Jwt {
  const parts = token.trim().replace(/^bearer\s+/i, '').split('.')
  if (parts.length !== 3) throw new Error(`a JWT has 3 dot-separated parts, found ${parts.length}`)
  const json = (p: string, what: string) => {
    const t = toText(fromB64(p))
    if (t === null) throw new Error(`${what} is not valid UTF-8`)
    try {
      return JSON.parse(t)
    } catch {
      throw new Error(`${what} is not valid JSON`)
    }
  }
  const header = json(parts[0], 'header')
  const payload = json(parts[1], 'payload')
  const claims = ['iat', 'nbf', 'exp']
    .filter((k) => typeof payload?.[k] === 'number')
    .map((name) => ({ name, at: payload[name] as number }))
  return { header, payload, signature: parts[2], claims }
}
