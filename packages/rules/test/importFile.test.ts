// The import results file: built from what was read, recognised as a known system from its components, and read back strictly by the
// hosted app (a file of the wrong shape, or with anything that is not plain design data, is refused whole).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildImportFile, importProblems, importTokens, readImportFile, recogniseSystem } from '@higherwave/design-rules'
import { readFolderInventory } from '@higherwave/design-rules/inventory'

const repo = (path: string) => new URL(`../../../${path}`, import.meta.url).pathname
const starter = () => buildImportFile({
  tokens: { files: ['tokens.css'], result: importTokens([{ name: 'tokens.css', text: readFileSync(repo('starters/shadcn/src/styles/tokens.css'), 'utf8') }]) },
  inventories: [readFolderInventory(repo('starters/shadcn/src/components/ui'), '@/components/ui')],
})

test('the shadcn starter imports with no hand fixes, is recognised, and reads back as it was written', () => {
  const file = starter()
  assert.deepEqual(importProblems(file), [])
  assert.equal(file.system, 'shadcn')
  assert.equal(file.components[0].from, '@/components/ui')
  assert.ok(file.components[0].items.some((i) => i.name === 'Button' && i.import === '@/components/ui/button'))
  const back = readImportFile(JSON.parse(JSON.stringify(file)))
  assert.deepEqual(back.problems, [])
  assert.deepEqual(back.file, file)
})

test('the file holds results only: no file contents and no declaring files', () => {
  const text = JSON.stringify(starter())
  assert.ok(!text.includes('import * as'), 'no source code')
  assert.ok(!text.includes('"file"'), 'no declaring file paths')
  assert.ok(!text.includes('React.ComponentProps'), 'no type declarations')
})

test('Carbon is recognised by its React package; a few look-alike names are not shadcn', () => {
  assert.equal(recogniseSystem([{ source: 'package', from: '@carbon/react@1.121.0', components: [] }]), 'carbon')
  assert.equal(recogniseSystem([{ source: 'package', from: '@carbon/reactive@1.0.0', components: [] }]), null)
  assert.equal(recogniseSystem([{ source: 'folder', from: '@/ui', components: [{ name: 'Button' }, { name: 'Card' }, { name: 'Sheet' }] }]), null)
})

test('the reader refuses a file of the wrong shape or with values that are not plain design data, and never trusts its system', () => {
  const good = JSON.parse(JSON.stringify(starter()))
  const refuse = (change: (f: any) => void, words: string) => {
    const f = JSON.parse(JSON.stringify(good)); change(f)
    const r = readImportFile(f)
    assert.equal(r.file, null, words)
    assert.ok(r.problems.some((p) => p.includes(words)), `${words}: ${r.problems.join(' | ')}`)
  }
  refuse((f) => { f.harmonicImport = 2 }, 'format 1')
  refuse((f) => { f.source = 'console.log(1)' }, 'fields an import does not have')
  refuse((f) => { f.tokens.core.primary.value = 'url(https://example.test/x.png)' }, 'tokens.core.primary is not a plain token value')
  refuse((f) => { f.tokens.core.primary.value = 'red;}body{display:none' }, 'tokens.core.primary is not a plain token value')
  refuse((f) => { f.tokens.core.sparkle = { value: '#fff', how: 'found', from: null } }, 'not a core token')
  refuse((f) => { f.tokens.notes.push('<script>alert(1)</script>') }, 'lists of sentences')
  refuse((f) => { f.components[0].items[0].name = 'Button(); fetch()' }, 'needs a name and an import path')
  refuse((f) => { f.components[0].items = Array.from({ length: 2001 }, (_, i) => ({ name: `C${i}`, import: '@/x', kind: 'component', status: 'stable' })) }, 'more than 2000 components')
  const claimed = JSON.parse(JSON.stringify(good)); claimed.components = []; claimed.system = 'shadcn'
  assert.equal(readImportFile(claimed).file?.system, null, 'the system is worked out from the components, not taken from the file')
  assert.equal(readImportFile('not json at all').file, null)
})
