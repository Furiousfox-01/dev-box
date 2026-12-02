// Prints a LAN URL as a QR code in the terminal, so a phone can scan it instead of typing an IP.
//   npm run qr                 -> the dev server (5173)
//   npm run qr 8080            -> another port on this machine
//   npm run qr https://host/x  -> any URL
import { qrModules } from '../src/lib/qr.ts'
import { networkInterfaces } from 'node:os'

const lanUrls = (port) =>
  Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => `http://${i.address}:${port}/`)

const Q = 2 // quiet zone, in modules

/** QR as half-block rows: each character cell carries two modules, so the code comes out square. */
export function qrAnsi(text) {
  const m = qrModules(text, 'M')
  const n = m.length + Q * 2
  const dark = (r, c) => r >= Q && c >= Q && r < m.length + Q && c < m.length + Q && m[r - Q][c - Q]
  let out = ''
  for (let r = 0; r < n; r += 2) {
    for (let c = 0; c < n; c++) out += `\x1b[${dark(r, c) ? 30 : 97};${dark(r + 1, c) ? 40 : 107}m▀`
    out += '\x1b[0m\n'
  }
  return out
}

export function urlFor(arg) {
  if (/^https?:\/\//.test(arg)) return { url: arg, others: [] }
  const [first, ...others] = lanUrls(Number(arg) || 5173)
  return { url: first ?? `http://localhost:${Number(arg) || 5173}/`, others }
}

if (process.argv[1]?.endsWith('lanqr.mjs')) {
  const { url, others } = urlFor(process.argv[2] ?? '5173')
  console.log('\n' + qrAnsi(url) + '  ' + url + '  (scan with the phone camera)')
  if (others.length) console.log('  other interfaces: ' + others.join('  ') + '\n  wrong one? npm run qr <url>')
  console.log('')
}
