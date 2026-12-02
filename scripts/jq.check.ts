// run: node scripts/jq.check.ts
import assert from 'node:assert/strict'
import { runJq } from '../src/lib/jq.ts'
import { jsonRoots, parseJson } from '../src/lib/columns.ts'

const es = '{"hits":{"hits":[{"_id":"a","_source":{"url":"/t","latency":"432"}},{"_id":"b","_source":{"url":"/p","latency":"77"}}]}}'

// a query straight from a shell: filter + builtins
const out = await runJq(jsonRoots(es)!, '.hits.hits[]._source | select(.latency|tonumber > 400)')
assert.equal(out.trim(), '{"url":"/t","latency":"432"}')
// jq output feeds the table parser as NDJSON
assert.deepEqual(parseJson(await runJq(jsonRoots(es)!, '.hits.hits[]._source')), [['url', 'latency'], ['/t', '432'], ['/p', '77']])
// NDJSON input: the filter runs per document
assert.equal((await runJq(jsonRoots('{"a":1}\n{"a":2}')!, '.a')).trim(), '1\n2')
// jq errors surface, they do not silently empty the table
await assert.rejects(runJq(jsonRoots('{"a":1}')!, '.a | nosuchfn'), /nosuchfn/)

console.log('jq ok')
