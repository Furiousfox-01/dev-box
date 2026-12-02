// run: node scripts/logs.check.ts
import assert from 'node:assert/strict'
import { parseLogs, parseQuery, matches, columnsOf, normLevel, splitConcatenated } from '../src/lib/logs.ts'

// --- formats
assert.equal(parseLogs('{"level":"info","msg":"a"}\n{"level":"warn","msg":"b"}').format, 'ndjson')
assert.equal(parseLogs('[{"msg":"a"},{"msg":"b"}]').format, 'json')
assert.equal(parseLogs('{"msg":"a"}\n\n{"msg":"b"}\n').entries.length, 2)
assert.equal(parseLogs('plain line\nERROR boom').format, 'text')
assert.equal(parseLogs('plain line\nERROR boom').entries[1].level, 'error')
assert.deepEqual(splitConcatenated('{\n "a":1\n}\n{\n "a":2\n}'), ['{\n "a":1\n}', '{\n "a":2\n}'])
assert.equal(normLevel('Error'), 'error')
assert.equal(normLevel(50), 'error')

// --- euler-shaped line: the identifying field is `action`, not `message`
const euler = (action: string, message: string, extra = '') =>
  `{"schema_version":"V2","timestamp":"2026-11-20 11:39:46.273","level":"Error","hostname":"h1","env":"uat","message":${JSON.stringify(message)},"action":"${action}"${extra}}`
const r = parseLogs([
  euler('RUPAY_RESPONSE_DECODE_FAILED', '{"errMessage":"Failed reading: not a valid json value"}', ',"error_tag":"RESPONSE_DECODE_ERROR"'),
  euler('XTenantHost Header validation failed', 'XTenantHost', ',"error_tag":"VALIDATION"'),
].join('\n'))
assert.equal(r.entries.length, 2)
assert.ok(r.entries[0].msg.startsWith('RUPAY_RESPONSE_DECODE_FAILED'), 'action shows in the row line: ' + r.entries[0].msg)
assert.equal(r.entries[1].msg, 'XTenantHost Header validation failed', 'action already containing the message is not doubled')
assert.ok(matches(r.entries[0], parseQuery('rupay_response_decode_failed')), 'free-text search finds it')
assert.ok(matches(r.entries[0], parseQuery('action:RUPAY_RESPONSE_DECODE_FAILED')), 'field search finds it')
assert.ok(!matches(r.entries[1], parseQuery('action:RUPAY_RESPONSE_DECODE_FAILED')))

// --- columns: constant fields must not eat the cap and hide `action`
assert.deepEqual(columnsOf(r.entries, 3), ['message', 'action', 'error_tag'], 'constant keys never take a slot a varying key wants')
const cols = columnsOf(r.entries, 12)
assert.ok(cols.indexOf('action') < cols.indexOf('schema_version'), 'varying keys outrank constants: ' + cols)
// a file where every field is constant still gets columns rather than an empty header
assert.deepEqual(columnsOf(parseLogs('{"a":1,"b":2}\n{"a":1,"b":2}').entries, 4), ['a', 'b'])

console.log('logs.check ok')

// --- latency + transactions
import { latencyOf, groupTxns, fmtMs } from '../src/lib/logs.ts'
{
  const L = (o: object) => JSON.stringify(o)
  const p = parseLogs([
    L({ time: '2026-11-20T06:00:00.000Z', level: 'info', txn_id: 'A', gateway: 'RUPAY' }),
    L({ time: '2026-11-20T06:00:01.000Z', level: 'error', txn_id: 'A', gateway: 'RUPAY', latency_ms: 2800 }),
    L({ time: '2026-11-20T06:00:02.500Z', level: 'info', txn_id: 'A', gateway: 'HDFC', duration: '120' }),
    L({ time: '2026-11-20T05:00:00.000Z', level: 'error', order_id: 'B' }),
    L({ level: 'info', msg: 'no id' }),
  ].join('\n')).entries
  assert.equal(latencyOf(p[1]), 2800)
  assert.equal(latencyOf(p[2]), 120)
  assert.equal(latencyOf(p[0]), null)
  const g = groupTxns(p)
  assert.deepEqual(g.map((x) => x.id), ['B', 'A'], 'oldest first, id-less lines skipped')
  assert.equal(g[1].span, 2500)
  assert.equal(g[1].outcome, 'recovered')
  assert.equal(g[1].firstFail, 1)
  assert.deepEqual(g[1].path, ['RUPAY', 'HDFC'])
  assert.equal(g[0].outcome, 'failed')
  assert.equal(fmtMs(281), '281 ms')
  assert.equal(fmtMs(28041), '28.0 s')
}
