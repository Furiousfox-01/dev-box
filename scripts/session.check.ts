// run: node scripts/session.check.ts
import assert from 'node:assert/strict'

const mem = new Map<string, string>()
let quota = Infinity
;(globalThis as any).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (v.length > quota) throw new Error('QuotaExceededError')
    mem.set(k, v)
  },
  removeItem: (k: string) => void mem.delete(k),
}
mem.set('devbox.session', JSON.stringify({ at: 1, tools: { logs: { source: 'a'.repeat(20), view: 'table' }, diff: { a: '', b: '' }, time: { tz: 'Asia/Kolkata' } } }))

const s = await import('../src/lib/session.ts')
assert.deepEqual(s.meta()?.names, ['logs'], 'empty tools and short settings are not offered')
assert.equal(s.restored('logs'), undefined, 'nothing restored before the user accepts')

s.restore()
assert.equal((s.restored('logs') as any).source, 'a'.repeat(20))
s.track('json', { text: '{}' })
s.flush()
assert.deepEqual(Object.keys(JSON.parse(mem.get('devbox.session')!).tools).sort(), ['diff', 'json', 'logs', 'time'], 'untouched tools survive a save')

let dropped: string[] = []
s.onDropped((d) => (dropped = d))
s.track('logs', { source: 'x'.repeat(4_500_000) })
s.flush()
assert.deepEqual(dropped, ['logs'], 'oversize tool dropped, others kept')
assert.ok(JSON.parse(mem.get('devbox.session')!).tools.json)

// browser quota stricter than our cap: the big tool goes, small tools are still saved
quota = 100_000
s.track('logs', { source: 'x'.repeat(150_000) })
s.flush()
assert.deepEqual(dropped, ['logs'])
assert.ok(JSON.parse(mem.get('devbox.session')!).tools.json, 'small tools survive a quota failure')

s.reset()
assert.equal(mem.has('devbox.session'), false)
s.track('json', { text: '{"after":"reset"}' })
s.flush()
assert.equal(mem.has('devbox.session'), false, 'nothing is saved again after start fresh')
console.log('session ok')
