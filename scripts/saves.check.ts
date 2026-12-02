// run: node scripts/saves.check.ts
import assert from 'node:assert/strict'

const mem = new Map<string, string>()
let quota = Infinity
;(globalThis as unknown as { localStorage: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (v.length > quota) throw new Error('QuotaExceededError')
    mem.set(k, v)
  },
  removeItem: (k: string) => void mem.delete(k),
}

const s = await import('../src/lib/saves.ts')

assert.deepEqual(s.list('mermaid'), [])
assert.equal(s.write('mermaid', 'flow', 'flowchart TD\n A-->B'), null)
assert.equal(s.write('mermaid', ' seq ', 'sequenceDiagram'), null)
assert.deepEqual(s.list('mermaid'), ['flow', 'seq'], 'names are trimmed and sorted')
assert.equal(s.read('mermaid', 'flow'), 'flowchart TD\n A-->B')
assert.deepEqual(s.list('markdown'), [], 'tools do not share saves')

// same name overwrites, the other saves survive
assert.equal(s.write('mermaid', 'flow', 'flowchart LR'), null)
assert.equal(s.read('mermaid', 'flow'), 'flowchart LR')
assert.deepEqual(s.list('mermaid'), ['flow', 'seq'])

assert.equal(s.write('mermaid', '  ', 'x'), 'name required')
quota = 10
assert.match(s.write('mermaid', 'big', 'x'.repeat(50)) ?? '', /storage full/)
assert.equal(s.read('mermaid', 'big'), undefined, 'a failed save changes nothing')
quota = Infinity

s.remove('mermaid', 'flow')
assert.deepEqual(s.list('mermaid'), ['seq'])
// corrupt store reads as empty rather than throwing
mem.set('devbox.saves.json', '{oops')
assert.deepEqual(s.list('json'), [])

console.log('saves ok')
