import qrcode from 'qrcode-generator'
import jsQR from 'jsqr'

export type Ecc = 'L' | 'M' | 'Q' | 'H'

/** Module matrix for `text` (UTF-8). Throws if it does not fit in the largest QR code. */
export function qrModules(text: string, ecc: Ecc): boolean[][] {
  qrcode.stringToBytes = (t) => [...new TextEncoder().encode(t)] // default is Latin-1: ✓ and é would come out wrong
  const qr = qrcode(0, ecc)
  qr.addData(text, 'Byte')
  try {
    qr.make()
  } catch {
    throw new Error('too much text for one QR code')
  }
  const n = qr.getModuleCount()
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)))
}

export function qrSvg(text: string, ecc: Ecc, fg = '#000', bg = '#fff', margin = 4): string {
  const m = qrModules(text, ecc)
  const size = m.length + margin * 2
  let d = ''
  m.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) if (row[c]) d += `M${c + margin} ${r + margin}h1v1h-1z`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size * 8}" height="${size * 8}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="${bg}"/><path d="${d}" fill="${fg}"/></svg>`
}

/** Decode a QR code from RGBA pixels; null when none is found. */
export function readQr(rgba: Uint8ClampedArray, w: number, h: number): string | null {
  return jsQR(rgba, w, h, { inversionAttempts: 'attemptBoth' })?.data ?? null
}
