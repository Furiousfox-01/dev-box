// run: node scripts/jsonDiff.check.ts
import assert from 'node:assert/strict'
import { diffJson, flattenDiff, openIds, searchDiff } from '../src/lib/jsonDiff.ts'
import { idOf } from '../src/lib/jsonTree.ts'

const A = { id: 1, status: 'PENDING', meta: { gw: 'RUPAY', retry: 1 }, tags: ['a', 'b'], gone: true }
const B = { id: 1, status: 'CHARGED', meta: { gw: 'RUPAY', retry: 1 }, tags: ['a', 'b', 'c'], fresh: { x: 1, y: 2 } }
const d = diffJson(A, B)
const by = (k: string) => d.children.find((c) => c.key === k)!
assert.equal(d.status, 'changed')
assert.equal(by('id').status, 'same')
assert.equal(by('status').status, 'changed')
assert.equal(by('meta').status, 'same', 'equal subtree is same')
assert.equal(by('tags').changes, 1, 'one item appended')
assert.equal(by('tags').children[2].status, 'added')
assert.equal(by('gone').status, 'removed')
assert.equal(by('fresh').status, 'added')
assert.equal(by('fresh').children.length, 2)
assert.equal(d.changes, 4, 'status, tags[2], gone, fresh')
assert.deepEqual(d.children.map((c) => c.key), ['id', 'status', 'meta', 'tags', 'gone', 'fresh'], "A's order, then new keys")
assert.deepEqual(diffJson(A, B, true).children.map((c) => c.key), ['fresh', 'gone', 'id', 'meta', 'status', 'tags'])
// type change and identical docs
assert.equal(diffJson({ v: 1 }, { v: '1' }).children[0].status, 'changed')
assert.equal(diffJson([1, { a: 2 }], [1, { a: 2 }]).changes, 0)
// opening: only containers holding changes
const o = openIds(d, 'changes')
assert.ok(o.has(idOf([])) && o.has(idOf(['tags'])) && !o.has(idOf(['meta'])) && !o.has(idOf(['fresh'])))
// rows: only-changes hides same nodes
const all = flattenDiff(d, openIds(d, Infinity))
const only = flattenDiff(d, openIds(d, Infinity), true)
assert.ok(only.length < all.length)
assert.ok(only.every((r) => r.node.status !== 'same' || r.depth === 0))
assert.deepEqual(searchDiff(d, 'charged').map((n) => n.key), ['status'], 'search sees the B side')
assert.deepEqual(searchDiff(d, 'pending').map((n) => n.key), ['status'], 'and the A side')

// --- revert
import { adopt, getIn, setIn, restyle } from '../src/lib/jsonDiff.ts'
{
  const A = { s: 'PENDING', list: [1, 2], gone: true, err: '{"code":"503","msg":"x"}' }
  const B = { s: 'CHARGED', list: [1, 2, 3], fresh: 1, err: '{"code":"504","msg":"x"}' }
  assert.equal((adopt(A, B, ['s']) as typeof B).s, 'PENDING', 'changed leaf takes the other side')
  assert.deepEqual((adopt(A, B, ['list', 2]) as typeof B).list, [1, 2], 'added array item removed')
  assert.deepEqual((adopt(B, A, ['list', 2]) as typeof A).list, [1, 2, 3], 'missing array item inserted')
  assert.ok(!('fresh' in (adopt(A, B, ['fresh']) as object)), 'added key removed')
  assert.equal((adopt(A, B, ['gone']) as Record<string, unknown>).gone, true, 'removed key restored')
  assert.equal(getIn(B, ['err', 'code']), '504', 'paths cross JSON strings')
  assert.equal((adopt(A, B, ['err', 'code']) as typeof B).err, '{"code":"503","msg":"x"}', 'and edits re-stringify them')
  assert.equal(B.s, 'CHARGED', 'inputs are not mutated')
  assert.equal(setIn(1, [], 2), 2)
  assert.equal(restyle({ a: 1 }, '{"a":0}'), '{"a":1}')
  assert.equal(restyle({ a: 1 }, '{\n    "a": 0\n}'), '{\n    "a": 1\n}')
}
