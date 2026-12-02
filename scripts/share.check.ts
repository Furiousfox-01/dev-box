// run: node scripts/share.check.ts
import assert from 'node:assert/strict'
import { toUrl, hostUrl, isLoopback, payloadOf } from '../src/lib/share.ts'
import { qrModules, readQr } from '../src/lib/qr.ts'

// --- links a phone should open
assert.equal(toUrl('https://example.com/a?b=1#c'), 'https://example.com/a?b=1#c')
assert.equal(toUrl('  example.com  '), 'http://example.com')
assert.equal(toUrl('192.168.1.5:5173'), 'http://192.168.1.5:5173')
assert.equal(toUrl('localhost:7777/x'), 'http://localhost:7777/x')
assert.equal(toUrl('mailto:a@b.com'), 'mailto:a@b.com')
assert.equal(toUrl('otpauth://totp/x?secret=JBSW'), 'otpauth://totp/x?secret=JBSW')

// --- text that must NOT be mangled into a link
assert.equal(toUrl('hello there'), null, 'prose is text')
assert.equal(toUrl('AKIAIOSFODNN7:wJalrXUtnFEMI/K7MDENG'), null, 'a secret with a colon is not a scheme')
assert.equal(toUrl('ghp_16C7e42F292c6912E7710c838347Ae178B4a'), null)
assert.equal(toUrl('v1.2.3'), null, 'a version is not a host')
assert.equal(toUrl(''), null)

// --- host / port / path builder
assert.equal(hostUrl('192.168.1.5', '5173'), 'http://192.168.1.5:5173/')
assert.equal(hostUrl('192.168.1.5', ''), 'http://192.168.1.5/')
assert.equal(hostUrl('192.168.1.5', '5173', 'api/health'), 'http://192.168.1.5:5173/api/health')
assert.equal(hostUrl('192.168.1.5', '5173', '/api'), 'http://192.168.1.5:5173/api', 'leading slash not doubled')
assert.equal(hostUrl('http://box.local:8080/old', '3000'), 'http://box.local:3000/', 'a pasted URL keeps only its host')
assert.equal(hostUrl('  ', '5173'), '', 'no host, no URL')
assert.equal(hostUrl('x', 'abc5173x'), 'http://x:5173/', 'non-digits ignored in the port')

assert.ok(isLoopback('http://localhost:5173/'))
assert.ok(isLoopback('http://127.0.0.1:5173/'))
assert.ok(!isLoopback('http://192.168.1.5:5173/'))
assert.ok(!isLoopback('https://example.com'))

// --- what the QR carries
assert.deepEqual(payloadOf('example.com'), { data: 'http://example.com', url: 'http://example.com' })
assert.deepEqual(payloadOf('my secret'), { data: 'my secret', url: null })

// --- end to end: a phone decoding what we drew gets exactly that payload
function scan(text: string): string | null {
  const m = qrModules(text, 'M')
  const q = 4, s = 4, n = (m.length + q * 2) * s
  const px = new Uint8ClampedArray(n * n * 4).fill(255)
  m.forEach((row, r) =>
    row.forEach((dark, c) => {
      if (!dark) return
      for (let y = 0; y < s; y++)
        for (let x = 0; x < s; x++) {
          const i = (((r + q) * s + y) * n + (c + q) * s + x) * 4
          px[i] = px[i + 1] = px[i + 2] = 0
        }
    }),
  )
  return readQr(px, n, n)
}
for (const t of ['http://192.168.1.5:5173/', 'https://example.com/a?b=1#c', 'wJalrXUtnFEMI/K7MDENG+bPxRfiCY', 'héllo ✓ 秘密']) {
  assert.equal(scan(payloadOf(t).data), t, 'round-trips through a real QR decode: ' + t)
}

console.log('share.check ok')
