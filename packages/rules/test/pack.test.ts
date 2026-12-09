// The rule pack: what is built from the registry, and that a checker refuses anything that is not exactly what was released.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validatePage, optionsFromProfile } from '@higherwave/design-rules'
import { MANIFEST, PACK_FORMAT, PackError, makeManifest, optionsFromPack, readPack, verifyPack, writePack } from '@higherwave/design-rules/pack'

const repo = (path: string) => new URL(`../../../${path}`, import.meta.url).pathname
const registry = (name: string) => readFileSync(repo(`registry/${name}`), 'utf8')
const tmp = () => mkdtempSync(join(tmpdir(), 'rule-pack-'))
const FILES = { 'profile.json': '{"name":"Acme"}', 'components.json': '{"allowed":[]}', 'tokens.json': '{}' }

test('the id comes from the files, not their names for the release: same bytes, same id', () => {
  const a = makeManifest(FILES, { name: 'Acme', version: '1.0.0' })
  const b = makeManifest({ ...FILES }, { name: 'Acme', version: 'renamed' })
  assert.equal(a.id, b.id)
  assert.equal(a.format, PACK_FORMAT)
  assert.notEqual(makeManifest({ ...FILES, 'tokens.json': '{"x":1}' }, { name: 'Acme', version: '1.0.0' }).id, a.id)
  assert.deepEqual(verifyPack(a, FILES), [])
})

test('a pack that is not exactly what was released is refused, with every reason', () => {
  const m = makeManifest(FILES, { name: 'Acme', version: '1.0.0' })
  assert.deepEqual(verifyPack(m, { ...FILES, 'tokens.json': '{"edited":true}' }), ['tokens.json has changed since the pack was made (checksum differs)'])
  const { 'tokens.json': _gone, ...missing } = FILES
  assert.deepEqual(verifyPack(m, missing), ['tokens.json is listed in pack.json but missing'])
  assert.deepEqual(verifyPack(m, { ...FILES, 'extra.json': '{}' }), ['extra.json is in the pack folder but not in pack.json'])
  assert.match(verifyPack({ ...m, format: 99 }, FILES)[0], /format 99 is not one this checker reads/)
  assert.deepEqual(verifyPack({ ...m, id: 'forged' }, FILES), ['the pack id does not match its file list'])
  const { 'components.json': _c, ...withoutComponents } = FILES
  assert.ok(verifyPack(makeManifest(withoutComponents, { name: 'Acme', version: '1' }), withoutComponents).includes('the pack has no components.json'))
})

test('the build script makes a pack from the registry that reads back and checks pages exactly as the registry does', () => {
  const out = join(tmp(), 'pack')
  const log = execFileSync('node', ['--experimental-strip-types', '--no-warnings', repo('scripts/build-pack.ts'), '--out', out, '--version', '9.9.9'], { encoding: 'utf8' })
  assert.match(log, /Rule pack ".+" 9\.9\.9/)
  const pack = readPack(out)
  assert.equal(pack.manifest.version, '9.9.9')
  assert.equal(pack.manifest.source?.repo, 'higherwave/design-system-mcp')
  assert.deepEqual(pack.profile, JSON.parse(registry('profile.json')))
  assert.ok(pack.patterns.length > 0, 'patterns travel with the pack, for the MCP tools that search them')
  const fromRegistry = optionsFromProfile(JSON.parse(registry('profile.json')), JSON.parse(registry('components.json')), JSON.parse(registry('tokens.json')))
  assert.deepEqual(optionsFromPack(pack), fromRegistry)
  const page = `import { Button, Accordion } from '@carbon/react'\nconst c = '#ff0000'\nexport default () => <button style={{ margin: 3 }}>x</button>`
  assert.deepEqual(validatePage(page, optionsFromPack(pack)), validatePage(page, fromRegistry))
  // The same build twice gives the same id: a pack can be rebuilt and compared.
  const again = join(tmp(), 'pack')
  execFileSync('node', ['--experimental-strip-types', '--no-warnings', repo('scripts/build-pack.ts'), '--out', again, '--version', 'other'], { encoding: 'utf8' })
  assert.equal(readPack(again).manifest.id, pack.manifest.id)
})

test('reading a pack folder that was edited by hand fails loudly instead of checking against it', () => {
  const dir = tmp()
  writePack(dir, { ...FILES, 'patterns/a.json': '{"id":"a"}' }, { name: 'Acme', version: '1' })
  assert.equal(readPack(dir).patterns.length, 1)
  writeFileSync(join(dir, 'tokens.json'), '{"changed":true}')
  assert.throws(() => readPack(dir), (e: unknown) => e instanceof PackError && /tokens\.json has changed/.test(e.message))
  rmSync(join(dir, MANIFEST))
  assert.throws(() => readPack(dir), /not a rule pack folder/)
})
