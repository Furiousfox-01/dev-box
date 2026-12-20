// run: node scripts/codec.check.ts
import assert from 'node:assert/strict'
import { toBytes, toB64, toHex, fromB64, fromHex, toText, b64url, decodeJwt } from '../src/lib/codec.ts'
import { parseTime, relative } from '../src/lib/time.ts'

const t = 'héllo ✓ 日本'
assert.equal(toText(fromB64(toB64(toBytes(t, 'text')))), t, 'non-latin1 text survives base64')
assert.equal(toHex(toBytes('Hi', 'text')), '4869')
assert.equal(toText(fromHex('0x48:69')), 'Hi')
assert.equal(toText(fromB64('SGk')), 'Hi', 'unpadded')
assert.equal(b64url(toB64(new Uint8Array([251, 255]))), '-_8')
assert.deepEqual([...fromB64('-_8')], [251, 255], 'url-safe in')
assert.throws(() => fromHex('abc'))
assert.throws(() => fromB64('a$b'))
assert.equal(toText(new Uint8Array([0xff, 0xfe])), null)

const seg = (o: unknown) => b64url(toB64(toBytes(JSON.stringify(o), 'text')))
const jwt = `${seg({ alg: 'HS256' })}.${seg({ sub: 'u', exp: 2000000000, name: 'é' })}.sig`
const d = decodeJwt('Bearer ' + jwt)
assert.equal((d.payload as any).name, 'é')
assert.deepEqual(d.claims, [{ name: 'exp', at: 2000000000 }])
assert.throws(() => decodeJwt('a.b'))

assert.equal(parseTime('1700000000')!.ms, 1700000000000)
assert.equal(parseTime('1700000000000')!.ms, 1700000000000)
assert.equal(parseTime('1700000000000000')!.ms, 1700000000000)
assert.equal(parseTime('1700000000000000000')!.ms, 1700000000000)
assert.equal(parseTime('2023-11-14T22:13:20Z')!.ms, 1700000000000)
assert.equal(parseTime('nope'), null)
assert.equal(relative(0, 3 * 36e5), '3 hours ago')
assert.equal(relative(2 * 864e5, 0), 'in 2 days')
console.log('codec/time ok')

// Python / Postgres timestamp forms (Safari's Date.parse rejects them raw; parseTime normalises)
{
  const { parseTime } = await import('../src/lib/time.ts')
  const at = Date.UTC(2026, 11, 15, 6, 48, 10, 730)
  assert.equal(parseTime('2026-12-15T06:48:10.730315+00:00')?.ms, at, 'µs fraction')
  const { epochExact, isoIn, weekOf, exactly, fracOf } = await import('../src/lib/time.ts')
  const p = parseTime('2026-12-15T06:48:10.730315+00:00')!
  assert.equal(p.frac, '730315', 'µs kept')
  assert.equal(epochExact(p, 6), '1797317290730315')
  assert.equal(epochExact(p, 9), '1797317290730315000')
  assert.equal(isoIn(p.ms, 'Asia/Kolkata', fracOf(p)), '2026-12-15T12:18:10.730315+05:30')
  assert.equal(isoIn(p.ms, 'UTC', fracOf(p), ' '), '2026-12-15 06:48:10.730315+00:00', 'python isoformat round trip')
  const ns = parseTime('1797317290730315123')!
  assert.equal(epochExact(ns, 9), '1797317290730315123', 'ns epoch exact past float precision')
  assert.equal(epochExact(parseTime('-1500')!, 6), '-1500000000', 'pre-1970 seconds')
  assert.equal(epochExact(parseTime('1969-12-31T23:59:59.250Z')!, 6), '-750000', 'pre-1970 with a fraction')
  assert.deepEqual(weekOf(p.ms, 'UTC'), { week: '2026-W51', day: 349 })
  assert.deepEqual(weekOf(Date.UTC(2027, 0, 1), 'UTC'), { week: '2026-W53', day: 1 }, 'Jan 1 2027 belongs to 2026-W53')
  assert.deepEqual(weekOf(Date.UTC(2024, 11, 30), 'UTC'), { week: '2025-W01', day: 365 }, 'Dec 30 2024 belongs to 2025-W01')
  assert.equal(exactly(0, 93784000), '1d 2h 3m 4s ago')
  assert.equal(exactly(3_600_000, 0), 'in 1h')
  assert.equal(parseTime('2026-12-15 06:48:10.730315+00')?.ms, at, 'postgres: space and +00')
  assert.equal(parseTime('2026-12-15T12:18:10.73+0530')?.ms, at, '+0530 and short fraction')
  assert.equal(parseTime('2026-12-15T06:48:10.730123456Z')?.ms, at, 'ns fraction')
  assert.equal(parseTime('2026-12-15T06:48')?.how, 'date string (no zone → local time)')
  assert.equal(parseTime('2026-12-15')?.how, 'date string')
}

// Base64 tab: auto-detect + unwrapping
import { detect, unwrap } from '../src/lib/codec.ts'
const u = (s: string) => toText(fromB64(s))
assert.equal(u('"eyJhIjoxfQ"'), '{"a":1}', 'JSON-quoted base64url')
assert.equal(u('data:text/plain;base64,SGk='), 'Hi', 'data: URL')
assert.equal(u('SGk%3D'), 'Hi', '%-encoded padding')
assert.equal(u('aGVs\\nbG8='), 'hello', 'literal \\n line wrap')
assert.equal(u('aGVs\nbG8='), 'hello', 'real line wrap')
assert.equal(unwrap('  a\\/b  '), 'a/b')
assert.deepEqual(detect('eyJhIjoxfQ'), { kind: 'base64', label: 'base64' })
assert.deepEqual(detect('eyJ1cmwiOiJodHRwczovL3guaW8_YT0xIn0'), { kind: 'base64', label: 'base64url' })
assert.equal(detect('"eyJhIjoxfQ"').kind, 'base64', 'quoted')
assert.equal(detect('héllo ✓').kind, 'text')
assert.equal(detect('test').kind, 'text', 'short word stays text')
assert.equal(detect('hello world').kind, 'text')
assert.equal(detect('de:ad:be:ef').kind, 'hex')
assert.equal(detect('0x48656c6c6f').kind, 'hex')
assert.equal(detect('48656c6c6f').kind, 'hex')
console.log('codec detect ok')
