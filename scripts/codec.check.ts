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
