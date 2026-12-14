import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { parseFeatureFile, checkFreshness, changedSince } from '../kb.mjs'

const FILE = 'src/items/ItemForm.tsx'
let repo
let sha0
let n = 0

const git = (...args) =>
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], {
    cwd: repo,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
const edit = (f) => {
  mkdirSync(dirname(join(repo, f)), { recursive: true })
  writeFileSync(join(repo, f), `change ${++n}\n`)
}
const commit = () => {
  git('add', '-A')
  git('commit', '-q', '-m', `c${n}`)
}
const parsed = (checkedAt, verifiedOn = '2026-12-11') => ({
  feature: 'item-editor',
  checkedAt,
  verifiedOn,
  anchors: [{ file: FILE, symbol: 'handleSave' }],
})

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'kb-test-'))
  git('init', '-q')
  edit(FILE)
  edit('README.md')
  commit()
  sha0 = git('rev-parse', 'HEAD')
})
afterEach(() => rmSync(repo, { recursive: true, force: true }))

test('untouched anchors are fresh', () => assert.equal(checkFreshness(repo, parsed(sha0), '2026-12-11').status, 'fresh'))
test('an edited anchored file is changed and listed', () => {
  edit(FILE)
  commit()
  assert.deepEqual(checkFreshness(repo, parsed(sha0), '2026-12-11'), { status: 'changed', files: [FILE] })
})
test('a renamed or deleted anchored file is missing', () => {
  git('mv', FILE, 'src/items/Form.tsx')
  commit()
  const r = checkFreshness(repo, parsed(sha0), '2026-12-11')
  assert.equal(r.status, 'missing')
  assert.deepEqual(r.files, [FILE])
})
test('older than 90 days is expired', () =>
  assert.equal(checkFreshness(repo, parsed(sha0, '2026-09-01'), '2026-12-11').status, 'expired'))
test('exactly 90 days is not expired, 91 is', () => {
  assert.equal(checkFreshness(repo, parsed(sha0, '2026-09-12'), '2026-12-11').status, 'fresh')
  assert.equal(checkFreshness(repo, parsed(sha0, '2026-09-11'), '2026-12-11').status, 'expired')
})
test('an unknown checkedAt commit is treated as changed, not a crash', () =>
  assert.deepEqual(checkFreshness(repo, parsed('deadbee'), '2026-12-11'), { status: 'changed', files: [FILE] }))
test('changedSince lists files changed after a commit', () => {
  edit('README.md')
  commit()
  assert.deepEqual(changedSince(repo, sha0), ['README.md'])
})
test('parseFeatureFile reads front matter, ignores unknown keys', () => {
  const text = `---
feature: item-editor
checkedAt: a1b2c3d
verifiedOn: 2026-12-11
owner: someone
anchors:
  - file: src/items/ItemForm.tsx
    symbol: handleSave
  - file: src/items/api.ts
---
# body
feature: not-this
`
  assert.deepEqual(parseFeatureFile(text), {
    feature: 'item-editor',
    checkedAt: 'a1b2c3d',
    verifiedOn: '2026-12-11',
    anchors: [{ file: 'src/items/ItemForm.tsx', symbol: 'handleSave' }, { file: 'src/items/api.ts' }],
  })
})
test('parseFeatureFile names the missing field', () => {
  const base = { feature: 'f: x', checkedAt: 'abc', verifiedOn: '2026-12-11' }
  const mk = (o) =>
    `---\n${Object.entries(o).map(([k, v]) => `${k}: ${v}`).join('\n')}\nanchors:\n  - file: a.ts\n---\n`
  for (const k of ['feature', 'checkedAt', 'verifiedOn']) {
    const o = { ...base }
    delete o[k]
    assert.throws(() => parseFeatureFile(mk(o)), new RegExp(k))
  }
  assert.throws(() => parseFeatureFile('---\nfeature: f\ncheckedAt: a\nverifiedOn: 2026-12-11\n---\n'), /anchors/)
})
test('a project in a subfolder of the repo gets project-relative paths', () => {
  const sub = 'apps/web'
  edit(`${sub}/${FILE}`)
  commit()
  const base = git('rev-parse', 'HEAD')
  edit(`${sub}/${FILE}`)
  edit('README.md')
  commit()
  const dir = join(repo, sub)
  assert.deepEqual(changedSince(dir, base), [FILE])
  assert.deepEqual(checkFreshness(dir, parsed(base), '2026-12-11'), { status: 'changed', files: [FILE] })
})
test('parseFeatureFile accepts a zero-indent anchors list', () => {
  const text = `---
feature: item-editor
checkedAt: a1b2c3d
verifiedOn: 2026-12-11
anchors:
- file: src/items/ItemForm.tsx
  symbol: handleSave
- file: src/items/api.ts
---
`
  assert.deepEqual(parseFeatureFile(text).anchors, [
    { file: 'src/items/ItemForm.tsx', symbol: 'handleSave' },
    { file: 'src/items/api.ts' },
  ])
})
test('an impossible date throws an error naming the field', () => {
  assert.throws(() => checkFreshness(repo, parsed(sha0, '2026-13-45'), '2026-12-11'), /verifiedOn/)
  assert.throws(() => checkFreshness(repo, parsed(sha0, '2026-02-30'), '2026-12-11'), /verifiedOn/)
})
