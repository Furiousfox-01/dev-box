// run: node scripts/tools.check.ts   (convert, sql, schema, qr, regex, hash, url, cron, text)
import assert from 'node:assert/strict'
import { convert, detect, parseAs } from '../src/lib/convert.ts'
import { formatSql } from '../src/lib/sql.ts'
import { toJsonSchema, toTypeScript, toSql } from '../src/lib/schema.ts'
import { qrModules, readQr } from '../src/lib/qr.ts'
import { run, replace, highlight } from '../src/lib/regex.ts'
import { digest, hmac, uuid4, uuid7, randomString, CHARSETS } from '../src/lib/hash.ts'
import { parseUrl, withParams, dec } from '../src/lib/url.ts'
import { parse, next, describe } from '../src/lib/cron.ts'
import { convertCase, words, counts, linesToArray } from '../src/lib/text.ts'

// ---- convert
assert.equal(detect('{"a":1}'), 'json')
assert.equal(detect('[server]\nport = 80'), 'toml')
assert.equal(detect('a: 1\nb:\n  - x'), 'yaml')
assert.equal(JSON.stringify(parseAs(convert('a: 1\nb:\n  - x\n  - y\nc: {d: true}', 'yaml', 'toml'), 'toml')), '{"a":1,"b":["x","y"],"c":{"d":true}}')
assert.equal(convert('[t]\nn = 9007199254740993', 'toml', 'json', 0), '{"t":{"n":"9007199254740993"}}', 'bigint stays exact')
assert.throws(() => convert('{"a":null}', 'json', 'toml'), /null/)
assert.throws(() => convert('42', 'json', 'toml'), /object or array/)
assert.match(convert('{"d":"x"}', 'json', 'yaml'), /^d: x/)

// ---- sql
assert.match(formatSql('select a,b from t where x=1', 'sql', 'upper', 2, false), /SELECT\n {2}a,\n {2}b\nFROM\n {2}t\nWHERE\n {2}x = 1/)

// ---- schema
const rows = [{ id: 1, name: 'a', tags: ['x'], at: '2024-01-02T03:04:05Z', extra: null }, { id: 2, name: 'b', tags: [], at: '2024-01-03T03:04:05Z', opt: 1.5 }]
const js = JSON.parse(toJsonSchema(rows))
assert.deepEqual(js.required, ['id', 'name', 'tags', 'at', 'extra'].filter((k) => k !== 'extra'), 'keys missing from a row are optional')
assert.equal(js.properties.id.type, 'integer')
assert.equal(js.properties.at.format, 'date-time')
assert.deepEqual(js.properties.extra.type, 'null')
const ts = toTypeScript({ user: { id: 1, tags: ['a'], pets: [{ n: 'x' }, { n: 'y', age: 2 }] }, ok: true })
assert.match(ts, /export interface Root \{\n {2}user: User\n {2}ok: boolean\n\}/)
assert.match(ts, /pets: PetsItem\[\]/)
assert.match(ts, /age\?: number/)
assert.match(toSql(rows, 'users'), /"id" BIGINT NOT NULL,\n {2}"name" TEXT NOT NULL,\n {2}"tags" JSONB NOT NULL,\n {2}"at" TIMESTAMPTZ NOT NULL,\n {2}"extra" TEXT,\n {2}"opt" DOUBLE PRECISION/)

// ---- qr: generate -> render to pixels -> decode
for (const text of ['hello', 'héllo ✓ https://example.com/a?b=1&c=2', 'x'.repeat(300)]) {
  const m = qrModules(text, 'M'), s = 6, q = 4, W = (m.length + q * 2) * s
  const px = new Uint8ClampedArray(W * W * 4).fill(255)
  m.forEach((row, r) => row.forEach((on, c) => { if (on) for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const i = (((r + q) * s + y) * W + (c + q) * s + x) * 4; px[i] = px[i + 1] = px[i + 2] = 0 } }))
  assert.equal(readQr(px, W, W), text, 'qr roundtrip ' + text.slice(0, 10))
}
assert.throws(() => qrModules('x'.repeat(5000), 'H'), /too much/)

// ---- regex
const r = run('(?<k>\\w+)=(\\d+)', '', 'a=1 b=22')
assert.ok(r.ok && r.matches.length === 2 && r.matches[1].named.k === 'b' && r.matches[1].groups[1] === '22')
assert.equal(run('(', '', 'x').ok, false)
assert.equal((run('', 'g', 'x') as any).matches.length, 0)
assert.equal((run('a*', '', 'baa') as any).matches.length, 3, 'empty matches advance instead of looping')
assert.equal(replace('(\\w)=(\\d)', 'g', 'a=1 b=2', '$2=$1'), '1=a 2=b')
assert.equal(highlight('<a>', (run('a', '', '<a>') as any).matches), '&lt;<mark class="m0">a</mark>&gt;\n', 'html is escaped')

// ---- hash
assert.equal(await digest('SHA-256', new TextEncoder().encode('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
assert.equal(await hmac('SHA-256', new TextEncoder().encode('key'), new TextEncoder().encode('The quick brown fox jumps over the lazy dog')), 'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8')
assert.match(uuid4(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
const u7 = uuid7(1700000000000)
assert.match(u7, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
assert.equal(parseInt(u7.replace(/-/g, '').slice(0, 12), 16), 1700000000000, 'uuid7 carries the ms timestamp')
assert.ok(uuid7(1) < uuid7(2 ** 40))
assert.match(randomString(40, CHARSETS.hex), /^[0-9a-f]{40}$/)

// ---- url
const p = parseUrl('https://u:p@example.com:8080/a/b?x=1&y=a%20b&x=2#frag')
assert.deepEqual(p.params, [['x', '1'], ['y', 'a b'], ['x', '2']])
assert.deepEqual(p.parts.find(([k]) => k === 'port'), ['port', '8080'])
assert.deepEqual(parseUrl('a=1&b=2').params, [['a', '1'], ['b', '2']], 'bare query string')
assert.equal(withParams('https://e.com/p?x=1#h', [['x', '2'], ['z', 'a b']]), 'https://e.com/p?x=2&z=a+b#h')
assert.equal(withParams('https://e.com/p#h?no', []), 'https://e.com/p#h?no')
assert.equal(dec('a%20b+c'), 'a b c')
assert.throws(() => dec('%E0%A4%A'), /malformed/)
assert.throws(() => parseUrl('not a url at all'))

// ---- cron
const at = (c: string, from: string, n = 3, utc = true) => next(parse(c), new Date(from), n, utc).map((d) => d.toISOString().slice(0, 16))
assert.deepEqual(at('*/15 * * * *', '2024-01-01T10:07:00Z'), ['2024-01-01T10:15', '2024-01-01T10:30', '2024-01-01T10:45'])
assert.deepEqual(at('0 9 * * MON-FRI', '2024-01-05T10:00:00Z', 2), ['2024-01-08T09:00', '2024-01-09T09:00'], 'skips the weekend')
assert.deepEqual(at('0 0 29 2 *', '2024-03-01T00:00:00Z', 1), ['2028-02-29T00:00'], 'leap day')
assert.deepEqual(at('0 0 13 * 5', '2024-01-01T00:00:00Z', 3), ['2024-01-05T00:00', '2024-01-12T00:00', '2024-01-13T00:00'], 'day-of-month OR weekday')
assert.deepEqual(at('@hourly', '2024-01-01T10:30:00Z', 1), ['2024-01-01T11:00'])
assert.equal(next(parse('*/20 * * * * *'), new Date('2024-01-01T00:00:05Z'), 2, true)[0].toISOString(), '2024-01-01T00:00:20.000Z', '6 fields = leading seconds')
assert.throws(() => parse('61 * * * *'), /out of range/)
assert.throws(() => parse('* * *'), /5 fields/)
assert.equal(describe('*/5 * * * *'), 'Every 5 minutes, every hour')
assert.equal(describe('30 9 * * *'), 'At 09:30')
assert.equal(describe('0 9 * * 1-5'), 'At 09:00 on Monday through Friday')
assert.equal(describe('* * * * *'), 'Every minute')
assert.equal(describe('0 0 1 * *'), 'At 00:00 on day 1 of the month')
assert.equal(describe('0 0 1 jan *'), 'At 00:00 on day 1 of the month in January')

// ---- text
assert.equal(linesToArray('aaa\nbbb'), '["aaa", "bbb"]')
assert.equal(linesToArray(' aaa\r\n\nbbb \n'), '["aaa", "bbb"]', 'trims, drops blanks and CRLF')
assert.equal(linesToArray('say "hi"\\x'), '["say \\"hi\\"\\\\x"]', 'quotes and backslashes escaped')
assert.equal(linesToArray(''), '[]')
assert.deepEqual(words('parseHTTPResponse_v2-final'), ['parse', 'HTTP', 'Response', 'v2', 'final'])
assert.equal(convertCase('parseHTTPResponse', 'snake_case'), 'parse_http_response')
assert.equal(convertCase('hello world\n\nfoo bar', 'camelCase'), 'helloWorld\n\nfooBar')
assert.equal(convertCase('Crème Brûlée!', 'slug'), 'creme-brulee')
assert.deepEqual(counts('a b\nc 😀'), { chars: 7, bytes: 10, words: 4, lines: 2 })
console.log('tools.check ok')

// ---- xlsx: build -> read back
import { buildXlsx, readXlsx, colName, cleanSheetName } from '../src/lib/xlsx.ts'
{
  const rows = [['id', 'name', 'note'], ['007', 'Ann <&> "Bo"', 'line1\nline2 ✓ 😀'], ['12', '=SUM(A1:A2)', '1.5'], ['12345678901234567890', '', '-3']]
  const back = readXlsx(buildXlsx(rows, true, 'a/b:c'))
  assert.equal(back.name, 'a b c')
  assert.deepEqual(back.rows.map((r) => r.map((c) => c.v)), rows, 'values survive the round trip')
  assert.equal(back.rows[1][0].n, false, 'leading zeros stay text')
  assert.equal(back.rows[2][0].n, true)
  assert.equal(back.rows[2][1].n, false, 'formula-looking text is a string, not a formula')
  assert.equal(back.rows[2][2].n, true)
  assert.equal(back.rows[3][0].n, false, '20 digits would lose precision as a number')
  assert.equal(readXlsx(buildXlsx([['a'], ['b', 'c', 'd']], false)).rows[0].length, 1, 'ragged rows ok')
  assert.deepEqual([colName(0), colName(25), colName(26), colName(701), colName(702)], ['A', 'Z', 'AA', 'ZZ', 'AAA'])
  assert.equal(cleanSheetName('x'.repeat(40)).length, 31)
  assert.throws(() => buildXlsx([Array(16385).fill('x')], false), /columns/)
  assert.ok(buildXlsx(Array.from({ length: 300_000 }, () => []), false).length > 0, '300k rows do not overflow the stack')
  assert.throws(() => readXlsx(new Uint8Array([1, 2, 3])), /valid/)
  // Excel-style: shared strings with rich text, a t="s" cell, a skipped (empty) cell
  const { zipSync, strToU8 } = await import('fflate')
  const z = zipSync({
    'xl/workbook.xml': strToU8('<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/sharedStrings.xml': strToU8('<sst><si><t>he</t></si><si><r><t>ll</t></r><r><t>o &amp; x</t></r></si></sst>'),
    'xl/worksheets/sheet1.xml': strToU8('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>1</v></c><c r="C1"><v>5</v></c><c r="D1" t="b"><v>1</v></c></row></sheetData></worksheet>'),
  })
  assert.deepEqual(readXlsx(z).rows[0].map((c) => c.v), ['llo & x', '', '5', 'TRUE'])
}
console.log('xlsx ok')

// ⌘K ranking
{
  const { rank } = await import('../src/lib/find.ts')
  const T = [
    { id: 'logs', name: 'Log Viewer', desc: 'inspect JSON logs' },
    { id: 'json', name: 'JSON', desc: 'format json' },
    { id: 'jwt', name: 'JWT Decoder', desc: 'decode tokens' },
    { id: 'hash', name: 'Hash / UUID', desc: 'sha hmac' },
  ]
  const ids = (q: string) => rank(T, q).map((t) => t.id)
  assert.deepEqual(ids('j').slice(0, 2), ['json', 'jwt'], 'prefix first, registry order kept')
  assert.equal(ids('uuid')[0], 'hash', 'word prefix inside the name')
  assert.equal(ids('lgv')[0], 'logs', 'in-order letters')
  assert.deepEqual(ids('tokens'), ['jwt'], 'falls back to the description')
  assert.deepEqual(ids('zzz'), [])
  assert.equal(ids('').length, 4)
}
