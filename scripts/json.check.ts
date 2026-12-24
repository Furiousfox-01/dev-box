// run: node scripts/json.check.ts
import assert from 'node:assert/strict'
import { unsafeNumbers, sortKeys, describeError, colorize, stats } from '../src/lib/json.ts'
import { parseTime } from '../src/lib/time.ts'

assert.deepEqual(unsafeNumbers('{"id":12345678901234567890,"ok":9007199254740991,"s":"99999999999999999999","f":1.5e300}'), ['12345678901234567890'])
assert.deepEqual(unsafeNumbers('[-9007199254740993]'), ['-9007199254740993'])
assert.deepEqual(unsafeNumbers('{"a":1}'), [])
assert.deepEqual(Object.keys(sortKeys({ b: 1, a: { d: 1, c: 2 } }) as object), ['a', 'b'])
const bad = '{\n  "a": 1,\n  "b": }'
const lc = (t: string) => { try { JSON.parse(t) } catch (e) { return describeError(e, t) } return '' }
assert.match(lc(bad), /line 3, col 8/)
assert.match(lc('{"a":1,}'), /line 1, col 8/)
assert.match(lc('[1,2'), /line 1, col 5/, 'truncated input points at the end')
assert.match(lc('{\n"a": tru\n}'), /line 2/)
assert.doesNotMatch(lc(bad), /is not valid JSON/, 'message is trimmed to the short form')
assert.ok(colorize('{"k":"v<b>"}').includes('&lt;b&gt;'), 'strings are escaped')
// forced units override the size guess
assert.equal(parseTime('1700000000', 'ms')!.ms, 1700000000)
assert.equal(parseTime('1700000000000', 's')!.ms, 1700000000000 * 1000)
assert.deepEqual(stats({ a: [1, { b: 2 }], c: 3 }), { keys: 3, depth: 3 })
assert.deepEqual(stats(Array(300_000).fill(0)), { keys: 0, depth: 1 }, 'huge arrays do not overflow the stack')
console.log('json ok')

// timestamps inside JSON values
import { timestampIn } from '../src/lib/time.ts'
assert.equal(timestampIn('created_at', '2026-11-20T06:00:00Z'), Date.UTC(2026, 10, 20, 6))
assert.equal(timestampIn('note', '2026-11-20T06:00:00Z'), Date.UTC(2026, 10, 20, 6), 'ISO date-time anywhere')
assert.equal(timestampIn('exp', 1764568800), 1764568800000, 'epoch seconds under a time key')
assert.equal(timestampIn('id', 1764568800), null, 'a 10-digit id is not a time')
assert.equal(timestampIn('x', 1764568800000), 1764568800000, '13-digit epoch ms anywhere')
assert.equal(timestampIn('latency_time', 281), null, 'small numbers are not 1970 dates')
assert.equal(timestampIn('name', 'May 2026 report'), null)
assert.equal(timestampIn(3, '2026-11-20 11:39:46.273'), Date.parse('2026-11-20T11:39:46.273'), 'array items too')
