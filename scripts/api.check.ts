// run: node scripts/api.check.ts
import assert from 'node:assert/strict'
import { fill, build, toCurl, parseCurl, shellWords, extract, runSteps, newReq, sampleWorkflow, type Built, type Res } from '../src/lib/api.ts'

// ---- templates
const miss = new Set<string>()
assert.equal(fill('{{base}}/o/{{ id }}/{{nope}}', { base: 'https://x', id: '7' }, miss), 'https://x/o/7/{{nope}}')
assert.deepEqual([...miss], ['nope'])
assert.match(fill('{{$timestamp}}', {}), /^\d{13}$/)
assert.match(fill('{{$uuid}}', {}), /^[0-9a-f-]{36}$/)

const r = { ...newReq(), method: 'POST', url: '{{base}}/orders', body: '{"a":"{{v}}"}', headers: [{ on: true, k: 'X-K', v: '{{k}}' }, { on: false, k: 'Off', v: '1' }] }
const b = build(r, { base: 'https://api.test', v: 'x', k: 'kk' })
assert.deepEqual(b, { method: 'POST', url: 'https://api.test/orders', headers: { 'X-K': 'kk', 'Content-Type': 'application/json' }, body: '{"a":"x"}', missing: [] })
assert.equal(build({ ...r, method: 'GET' }, {}).body, undefined, 'GET sends no body')
assert.deepEqual(build({ ...r, bodyType: 'raw' }, {}).headers, { 'X-K': '{{k}}' }, 'raw adds no content-type')
assert.deepEqual(build(r, {}).missing.sort(), ['base', 'k', 'v'])

// ---- shell words
assert.deepEqual(shellWords(`curl 'a b' "c\\"d" e\\ f $'g\\nh' \\\n -X`), ['curl', 'a b', 'c"d', 'e f', 'g\nh', '-X'])
assert.throws(() => shellWords("curl 'x"), /unclosed/)

// ---- curl round trip
const c = toCurl(b)
assert.equal(c, `curl https://api.test/orders \\\n  -H 'X-K: kk' \\\n  -H 'Content-Type: application/json' \\\n  --data-raw '{"a":"x"}'`)
const back = parseCurl(c)
assert.equal(back.method, 'POST')
assert.equal(back.url, 'https://api.test/orders')
assert.equal(back.bodyType, 'json')
assert.equal(back.body, '{"a":"x"}')
assert.deepEqual(back.headers, [{ on: true, k: 'X-K', v: 'kk' }], 'implied content-type is dropped')
assert.equal(toCurl({ method: 'DELETE', url: 'https://e.com/x?a=1&b=2', headers: {}, missing: [] }), `curl -X DELETE 'https://e.com/x?a=1&b=2'`)
assert.match(toCurl({ method: 'POST', url: 'u', headers: {}, body: "it's", missing: [] }), /--data-raw 'it'\\''s'$/)
assert.equal(parseCurl(toCurl({ method: 'POST', url: 'u', headers: {}, body: "it's", missing: [] })).body, "it's")

// ---- curl as devtools / docs write it
const dev = parseCurl(`curl 'https://api.example.com/v1/pay?x=1' \\
  -H 'accept: */*' \\
  -H 'content-type: application/x-www-form-urlencoded' \\
  -b 'sid=abc' \\
  --data-raw 'amount=100&currency=INR' \\
  --compressed -sS -o /dev/null`)
assert.equal(dev.method, 'POST')
assert.equal(dev.url, 'https://api.example.com/v1/pay?x=1')
assert.equal(dev.bodyType, 'form')
assert.equal(dev.body, 'amount=100&currency=INR')
assert.deepEqual(dev.headers.map((h) => h.k), ['accept', 'Cookie'])
const u = parseCurl('curl -u key: -XPUT --url=https://e.com -d a=1 -d b=2')
assert.equal(u.method, 'PUT')
assert.equal(u.url, 'https://e.com')
assert.equal(u.body, 'a=1&b=2')
assert.deepEqual(u.headers[0], { on: true, k: 'Authorization', v: 'Basic ' + btoa('key:') })
assert.equal(parseCurl('curl -G https://e.com/s -d q=1').url, 'https://e.com/s?q=1')
const js = parseCurl(`curl https://e.com --json '{"a":1}'`)
assert.equal(js.method, 'POST')
assert.equal(js.bodyType, 'json')
assert.deepEqual(js.headers.map((h) => h.k), ['Accept'])
assert.equal(parseCurl('curl -I https://e.com').method, 'HEAD')
assert.throws(() => parseCurl('wget https://e.com'), /curl/)

// ---- extraction
const res = (status: number, body: unknown, headers: Record<string, string> = {}): Res => ({ status, statusText: '', headers, body: typeof body === 'string' ? body : JSON.stringify(body), ms: 5 })
const ex = extract(res(200, { data: { id: 'o1', items: [{ n: 3 }] } }, { 'X-Request-Id': 'rq' }), [
  { name: 'id', from: 'body', path: 'data.id' },
  { name: 'n', from: 'body', path: '$.data.items.0.n' },
  { name: 'obj', from: 'body', path: 'data.items.0' },
  { name: 'rid', from: 'header', path: 'x-request-id' },
  { name: '', from: 'body', path: 'ignored' },
])
assert.deepEqual(ex, { id: 'o1', n: '3', obj: '{"n":3}', rid: 'rq' })
assert.throws(() => extract(res(200, 'not json'), [{ name: 'x', from: 'body', path: 'a' }]), /x: path "a" not found/)

// ---- runner: chained vars, stop on failure, allowFail
const sent: Built[] = []
const fake = (map: Record<string, Res>) => async (b: Built) => (sent.push(b), map[b.method + ' ' + b.url] ?? res(404, ''))
const wf = sampleWorkflow()
const env = { base: 'https://sb', api_key: 'k', merchant_id: 'm' }
let ticks = 0
const run = await runSteps(wf.steps, env, async (b) => {
  if (b.method === 'POST') return res(200, { order_id: JSON.parse(b.body!).order_id })
  return res(200, { status: 'CHARGED' })
}, () => ticks++)
assert.ok(run.ok)
assert.equal(ticks, 2)
assert.match(run.vars.order_id, /^ord_\d+$/)
assert.equal(run.log[1].url, 'https://sb/orders/' + run.vars.order_id, 'step 2 uses the id step 1 extracted')
assert.deepEqual(run.log[1].extracted, { status: 'CHARGED' })

const steps = [{ ...newReq('a'), url: 'https://e/a' }, { ...newReq('b'), url: 'https://e/b' }, { ...newReq('c'), url: 'https://e/c' }]
const stop = await runSteps(steps, {}, fake({ 'GET https://e/a': res(200, '{}'), 'GET https://e/c': res(200, '{}') }))
assert.equal(stop.ok, false)
assert.equal(stop.log.length, 2, 'stops at the failing step')
assert.equal(stop.log[1].error, 'HTTP 404')
steps[1].allowFail = true
assert.equal((await runSteps(steps, {}, fake({ 'GET https://e/a': res(200, '{}'), 'GET https://e/c': res(200, '{}') }))).ok, true, 'allowFail continues')
const unset = await runSteps([{ ...newReq(), url: '{{base}}/x' }], {}, fake({}))
assert.match(unset.log[0].error!, /unset: \{\{base\}\}/)
const thrown = await runSteps(steps, {}, async () => { throw new Error('boom') })
assert.equal(thrown.log[0].error, 'boom')
console.log('api.check ok')
