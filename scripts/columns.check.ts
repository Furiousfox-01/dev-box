// run: node scripts/columns.check.ts
import assert from 'node:assert/strict'
import { parse, format, detect, parseJson, widest } from '../src/lib/columns.ts'

assert.deepEqual(parse('a,"b,1","c ""q"""\n1,2,3\n', 'auto').rows, [['a', 'b,1', 'c "q"'], ['1', '2', '3']])
assert.equal(detect('a\tb\tc\n1\t2\t3'), '\t')
assert.equal(detect('a;b\n1;2'), ';')
assert.equal(detect('NAME   STATUS\nweb    Up'), 'space')
assert.deepEqual(parse('NAME   STATUS\nweb    Up', 'auto').rows, [['NAME', 'STATUS'], ['web', 'Up']])
assert.deepEqual(parse('a,b\r\n1,2', ',').rows, [['a', 'b'], ['1', '2']])
assert.equal(format(['a', 'b'], [['x,y', 'q"']], 'csv').text, 'a,b\n"x,y","q"""')
assert.equal(JSON.parse(format(['a'], [['1']], 'json').text)[0].a, '1')
assert.ok(format(['a'], [['p|q']], 'md').text.includes('p\\|q'))

// json array / ndjson
assert.deepEqual(parse('[{"a":1,"b":"x"},{"b":"y","c":null}]', 'auto'), { rows: [['a', 'b', 'c'], ['1', 'x', ''], ['', 'y', '']], delim: 'json' })
assert.deepEqual(parse('{"a":1}\n{"a":2}\n', 'auto').rows, [['a'], ['1'], ['2']])
assert.deepEqual(parseJson('{\n  "a": {"n": 1}\n}'), [['a.n'], ['1']])
assert.deepEqual(parseJson('[1,2]'), [['value'], ['1'], ['2']])
assert.equal(parseJson('a,b\n1,2'), null)
assert.deepEqual(parse('a,b\n1,2', 'auto').delim, ',') // non-json still detected
assert.deepEqual(parse('{"a":1} oops', 'json').rows, [])

// nested json picked by path
assert.deepEqual(parseJson('{"meta":1,"data":{"rows":[{"a":1},{"a":2}]}}', 'data.rows'), [['a'], ['1'], ['2']])
assert.deepEqual(parseJson('{"ts":1,"p":{"a":9}}\n{"ts":2,"p":{"a":8}}', 'p'), [['a'], ['9'], ['8']])
assert.deepEqual(parseJson('[{"a":{"b":1}},{"a":{"b":2}}]', 'a.b'), [['value'], ['1'], ['2']])
// elasticsearch hits: fan out through the array, and from a whole response
const hit = (id: string) => `{"_id":"${id}","_source":{"url":"/t","latency":"${id}"}}`
assert.deepEqual(parseJson(`[${hit('1')},${hit('2')}]`, '_source'), [['url', 'latency'], ['/t', '1'], ['/t', '2']])
assert.deepEqual(parseJson(`{"hits":{"hits":[${hit('1')}]}}`, 'hits.hits._source'), [['url', 'latency'], ['/t', '1']])
assert.deepEqual(parseJson(`{"hits":{"hits":[${hit('9')}]}}`, 'hits.hits.0._id'), [['value'], ['9']])
assert.deepEqual(parseJson('{"a":1}', 'nope'), [])

// nested objects / arrays inside a record → dotted columns
assert.deepEqual(parseJson('[{"url":"/pay","tags":["emv","slow"],"err":{"code":402,"msg":"declined"}}]'), [
  ['url', 'tags.0', 'tags.1', 'err.code', 'err.msg'],
  ['/pay', 'emv', 'slow', '402', 'declined'],
])
assert.deepEqual(parseJson('[{"a":[],"b":{},"c":null}]'), [['a', 'b', 'c'], ['[]', '{}', '']])
// differing shapes union, missing cells blank
assert.deepEqual(parseJson('[{"p":{"x":1}},{"p":{"y":2}}]'), [['p.x', 'p.y'], ['1', ''], ['', '2']])
// a long array stays in one cell
assert.ok(parseJson(`[{"n":[${Array.from({ length: 17 }, (_, i) => i).join(',')}]}]`)?.[0].join() === 'n')
assert.deepEqual(parse('[{"a":1}]', 'auto', 'a').rows, [['value'], ['1']])

// widest row: a plain loop, so 300k rows don't overflow Math.max(...spread)
assert.equal(widest([]), 0)
assert.equal(widest([['a'], ['a', 'b', 'c'], []]), 3)
assert.equal(widest(Array.from({ length: 300_000 }, () => ['x', 'y'])), 2)

console.log('columns ok')
