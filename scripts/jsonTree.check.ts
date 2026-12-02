// run: node scripts/jsonTree.check.ts
import assert from 'node:assert/strict'
import { flatten, containers, search, ancestors, simplePath, at, jqPath, idOf, decodeNested } from '../src/lib/jsonTree.ts'

const doc = { a: { b: [1, { c: 'x' }] }, 'odd key': null, msg: '{"err":"boom"}' }
// only the root open → root + its 3 children
assert.equal(flatten(doc, new Set([idOf([])])).length, 4)
// everything open
const all = containers(doc)
assert.equal(all.size, 4, 'root, a, a.b, a.b[1]')
assert.equal(flatten(doc, all).length, 8)
assert.equal(containers(doc, 1).size, 1, 'depth 1 opens only the root')
// paths
assert.equal(jqPath(['a', 'b', 1, 'c']), '.a.b[1].c')
assert.equal(jqPath(['odd key']), '.["odd key"]')
assert.equal(jqPath([]), '.')
assert.deepEqual(simplePath('.a.b[1].c'), ['a', 'b', 1, 'c'])
assert.deepEqual(simplePath('$.a.b.1'), ['a', 'b', 1])
assert.deepEqual(simplePath('a.b'), ['a', 'b'])
assert.deepEqual(simplePath('.["odd key"]'), ['odd key'])
assert.deepEqual(simplePath('.'), [])
assert.equal(simplePath('.a | keys'), null, 'jq syntax is not a simple path')
assert.equal(simplePath('.a.b[]'), null)
assert.equal(at(doc, ['a', 'b', 1, 'c']), 'x')
assert.equal(at(doc, ['nope', 'x']), undefined)
// search: keys and primitive values, ancestors to open
const hits = search(doc, 'X')
assert.deepEqual(hits, [['a', 'b', 1, 'c']])
assert.deepEqual(ancestors(hits[0]), [idOf([]), idOf(['a']), idOf(['a', 'b']), idOf(['a', 'b', 1])])
assert.deepEqual(search(doc, 'odd'), [['odd key']])
// nested JSON strings
const marks = new WeakSet<object>()
const d = decodeNested(doc, marks) as { msg: { err: string } }
assert.equal(d.msg.err, 'boom')
assert.ok(flatten(d, containers(d), marks).some((r) => r.fromString && r.key === 'msg'))
assert.equal(doc.msg, '{"err":"boom"}', 'the source is not mutated')
