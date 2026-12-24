// run: node scripts/convert.check.ts   (TOML has no top-level array: it gets wrapped under a key)
import assert from 'node:assert/strict'
import { convert, parseAs } from '../src/lib/convert.ts'

const toml = (json: string, key?: string) => convert(json, 'json', 'toml', 2, key)
const back = (t: string) => JSON.stringify(parseAs(t, 'toml'))

// root array of objects -> array of tables
const objs = '[{"name":"a","port":1},{"name":"b","port":2}]'
assert.equal(toml(objs), '[[items]]\nname = "a"\nport = 1\n\n[[items]]\nname = "b"\nport = 2\n')
assert.equal(back(toml(objs)), '{"items":[{"name":"a","port":1},{"name":"b","port":2}]}', 'round trip keeps the wrapper')
assert.match(toml(objs, 'servers'), /^\[\[servers\]\]/m, 'custom key')
assert.match(toml(objs, '  '), /^\[\[items\]\]/m, 'blank key falls back')
assert.match(toml(objs, 'my key'), /^\[\["my key"\]\]/m, 'odd key gets quoted')

// root array of primitives, empty, mixed
assert.equal(back(toml('[1,2,3]')), '{"items":[1,2,3]}')
assert.equal(back(toml('[]')), '{"items":[]}')
assert.equal(back(toml('[1,{"a":1},[2]]')), '{"items":[1,{"a":1},[2]]}', 'TOML 1.0 allows mixed arrays')

// nested arrays of objects
const nested = '[{"n":"a","sub":[{"x":1},{"x":2}]}]'
assert.match(toml(nested), /^\[\[items\.sub\]\]/m)
assert.equal(back(toml(nested)), '{"items":[{"n":"a","sub":[{"x":1},{"x":2}]}]}')

// null is still an error, and the path names the wrapper
assert.throws(() => toml('[{"a":1},{"a":null}]'), /no null \(at items\[1\]\.a\)/)
assert.throws(() => toml('[null]'), /at items\[0\]/)

// yaml list root works the same way
assert.equal(back(convert('- a\n- b\n', 'yaml', 'toml')), '{"items":["a","b"]}')

// scalars still can't be TOML; objects are untouched
assert.throws(() => toml('"x"'), /object or array/)
assert.throws(() => toml('null'), /object or array/)
assert.equal(toml('{"a":1}'), 'a = 1\n')

// other directions never had the problem
assert.match(convert(objs, 'json', 'yaml'), /^- name: a/)
assert.equal(convert(objs, 'json', 'json', 0), '[{"name":"a","port":1},{"name":"b","port":2}]')
