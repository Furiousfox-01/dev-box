export type Algo = 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512'
export const ALGOS: Algo[] = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
const subtle = () => {
  if (!globalThis.crypto?.subtle) throw new Error('crypto.subtle is not available here (needs a secure context)')
  return globalThis.crypto.subtle
}

export async function digest(algo: Algo, data: BufferSource): Promise<string> {
  return hex(await subtle().digest(algo, data))
}

export async function hmac(algo: Algo, key: BufferSource, data: BufferSource): Promise<string> {
  const k = await subtle().importKey('raw', key, { name: 'HMAC', hash: algo }, false, ['sign'])
  return hex(await subtle().sign('HMAC', k, data))
}

export const uuid4 = () => crypto.randomUUID()

export function uuid7(now = Date.now()): string {
  const b = crypto.getRandomValues(new Uint8Array(16))
  for (let i = 0; i < 6; i++) b[i] = Math.floor(now / 2 ** (8 * (5 - i))) & 0xff // 48-bit ms timestamp
  b[6] = (b[6] & 0x0f) | 0x70
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

export const CHARSETS: Record<string, string> = {
  alphanumeric: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
  letters: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',
  digits: '0123456789',
  hex: '0123456789abcdef',
  symbols: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()-_=+[]{};:,.?',
}

/** Unbiased: bytes above the largest multiple of the charset size are rejected. */
export function randomString(len: number, chars: string): string {
  const max = 256 - (256 % chars.length)
  let out = ''
  while (out.length < len) {
    for (const b of crypto.getRandomValues(new Uint8Array(len * 2))) {
      if (b < max && out.length < len) out += chars[b % chars.length]
    }
  }
  return out
}
