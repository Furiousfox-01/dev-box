// run: node scripts/sniff.check.ts
import assert from 'node:assert/strict'
import { sniff } from '../src/lib/sniff.ts'

const tool = (s: string) => sniff(s)?.tool ?? null
const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIiwiZXhwIjoxNzAwMDAwMDAwfQ.sig_-x'

assert.equal(tool(jwt), 'jwt')
assert.equal(tool('Bearer ' + jwt), 'jwt')
assert.equal(tool('-----BEGIN RSA PRIVATE KEY-----\nMIIE\n-----END RSA PRIVATE KEY-----'), 'keys')
assert.equal(tool('-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----'), 'keys')
assert.equal(tool('{"a":1}\n{"a":2}\n{"b":3}'), 'logs', 'ndjson')
assert.equal(tool('2024-01-01 INFO started\n2024-01-01 ERROR boom\n2024-01-01 WARN slow'), 'logs', 'level lines')
assert.equal(tool('{\n  "a": 1,\n  "b": [1, 2]\n}'), 'json', 'pretty object is json, not logs')
assert.equal(tool('[1,2,3]'), 'json')
for (const e of ['1700000000', '1700000000000', '1700000000000000', '1700000000000000000']) assert.equal(tool(e), 'time', e)
assert.equal(tool('170000000'), null, '9 digits')
assert.equal(tool('2024-03-05T10:20:30Z'), 'time')
assert.equal(tool('2024-03-05 10:20:30.123+05:30'), 'time')
assert.equal(tool('https://api.example.com/v1/pay?id=1'), 'url')
assert.equal(tool('a=1&b=hello%20world'), 'url', 'escaped query')
assert.equal(tool('a=1&b=2'), null, 'no escapes: unsure')
assert.equal(tool('*/15 9-17 * * mon-fri'), 'cron')
assert.equal(tool('0 0 12 * * ?'), 'cron', '6 fields')
assert.equal(tool('SELECT id, amount FROM txn WHERE id = 1'), 'sql')
assert.equal(tool('select * from t'), 'sql')
assert.equal(tool('insert into t values (1)'), 'sql')
assert.equal(tool('WITH x AS (select 1) select * from x'), 'sql')
assert.equal(tool('aGVsbG8gd29ybGQgZnJvbSBkZXZib3g='), 'codec')
assert.equal(tool('aGVsbG8gd29ybGQgZnJvbSBkZXZib3g'), 'codec', 'unpadded')
assert.equal(tool('/w==//////////////////'), null, 'binary base64')

// prose and near-misses stay null
for (const p of [
  '',
  'hello there, how are you',
  'Select a file from your computer',
  'update the docs with new info from me',
  'Delete this later',
  'one two three four five',
  'supercalifragilisticexpialidocious',
  'internationalization',
  '{not json',
  'see https://example.com for more',
]) assert.equal(sniff(p), null, p)
