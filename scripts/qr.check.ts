// run: node scripts/qr.check.ts
import assert from 'node:assert/strict'
import { qrModules, readQr } from '../src/lib/qr.ts'
import { qrAnsi, urlFor } from './lanqr.mjs'

const url = 'http://10.230.223.182:5173/'
const m = qrModules(url, 'M')
const Q = 2 // same quiet zone qrAnsi prints

// a phone has to be able to read what we print: render the matrix and decode it back
const S = 6
const size = (m.length + Q * 2) * S
const px = new Uint8ClampedArray(size * size * 4).fill(255)
for (let r = 0; r < m.length; r++)
  for (let c = 0; c < m[r].length; c++)
    if (m[r][c])
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
          const i = (((r + Q) * S + y) * size + (c + Q) * S + x) * 4
          px[i] = px[i + 1] = px[i + 2] = 0
        }
assert.equal(readQr(px, size, size), url, 'QR with the quiet zone we print decodes back to the URL')

// terminal geometry: one character cell per module across, two module rows per line
const rows = qrAnsi(url).trimEnd().split('\n')
assert.equal(rows.length, Math.ceil((m.length + Q * 2) / 2))
assert.equal([...rows[0].replace(/\x1b\[[\d;]*m/g, '')].length, m.length + Q * 2)

assert.equal(urlFor('https://x.test/path').url, 'https://x.test/path')
assert.ok(urlFor('8080').url.endsWith(':8080/'), 'a bare port becomes a LAN (or localhost) URL')
assert.ok(urlFor().url.endsWith(':5173/'), 'no argument means the dev server')

console.log('qr.check ok')

