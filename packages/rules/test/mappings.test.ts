// Slot mappings: Carbon (registry/, Signal Flow's system) and the shadcn starter each fill all 21 starter slots (the first release's 18 and the chart slots) with components their own
// allowlist allows, map every required prop and say how every state is shown; validateMapping catches each way a mapping can fall short;
// a pack build refuses bad slot data.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { STARTER_PATTERNS, STARTER_SLOTS, checkMappings, slotsUsed, validateMapping, type SlotMapping } from '@higherwave/design-rules'
import { registryFiles, slotReport } from '@higherwave/design-rules/pack'

const repo = new URL('../../../', import.meta.url).pathname
const SYSTEMS = [
  { name: 'Carbon', dir: join(repo, 'registry'), package: '@carbon/react' },
  { name: 'shadcn starter', dir: join(repo, 'starters/shadcn/registry'), package: '@/components/ui' },
]
const mappingsOf = (dir: string): SlotMapping[] => readdirSync(join(dir, 'mappings')).sort().map((f) => JSON.parse(readFileSync(join(dir, 'mappings', f), 'utf8')))
const allowedOf = (dir: string): string[] => JSON.parse(readFileSync(join(dir, 'components.json'), 'utf8')).allowed.map((a: { name: string }) => a.name)

for (const sys of SYSTEMS) {
  test(`${sys.name}: every starter slot is mapped, with no problems, from allowed components`, () => {
    const r = checkMappings(mappingsOf(sys.dir), STARTER_SLOTS, { package: sys.package, allowed: allowedOf(sys.dir) })
    assert.deepEqual(r.problems, [])
    assert.deepEqual(r.unmapped, [])
    assert.equal(r.mapped.length, 21)
    assert.deepEqual(slotReport(registryFiles(sys.dir)).problems, [])
  })

  test(`${sys.name}: every slot the starter pattern uses is mapped, none confirmed yet`, () => {
    const mapped = new Set(mappingsOf(sys.dir).map((m) => m.slot))
    for (const p of STARTER_PATTERNS) for (const s of slotsUsed(p)) assert.ok(mapped.has(s), `${p.id} uses ${s}`)
    assert.ok(mappingsOf(sys.dir).every((m) => m.confirmedBy === null), 'a mapping is confirmed by a person, never by the one who drafted it')
  })
}

test('validateMapping names each way a mapping falls short', () => {
  const ok: SlotMapping = {
    slot: 'empty-state', components: [{ name: 'Button', import: '@acme/ui' }],
    props: { title: 'A heading', message: 'A p', action: 'Button' }, states: { default: 'Centred' }, gaps: [], confirmedBy: null,
  }
  const lib = { package: '@acme/ui', allowed: ['Button'] }
  assert.deepEqual(validateMapping(ok, STARTER_SLOTS, lib), [])
  assert.deepEqual(validateMapping({ ...ok, slot: 'hero' }, STARTER_SLOTS, lib), ['mapping hero: there is no slot "hero"'])
  assert.deepEqual(validateMapping({
    ...ok,
    components: [{ name: 'Callout', import: '@acme/ui' }, { name: 'Local', import: 'src/components/Local' }],
    props: { title: 'A heading', icon: 'An icon', action: ' ' },
    states: { default: 'Centred', loading: 'A spinner' },
    gaps: [''], confirmedBy: '',
  }, STARTER_SLOTS, lib), [
    'mapping empty-state: Callout is not in the allowlist, so code that uses it fails the source rules',
    'mapping empty-state: the slot has no prop "icon"',
    'mapping empty-state: says nothing about how action is passed',
    'mapping empty-state: the required prop message is not mapped',
    'mapping empty-state: the slot does not list the state "loading"',
    'mapping empty-state: gaps must be a list of sentences (empty for a full fit)',
    'mapping empty-state: confirmedBy is a person\'s name or null',
  ])
  assert.deepEqual(validateMapping({ ...ok, slot: 'confirm-dialog', props: {}, states: {} }, STARTER_SLOTS).filter((p) => p.includes('state')), [
    'mapping confirm-dialog: does not say how the open state is shown',
    'mapping confirm-dialog: does not say how the closed state is shown',
    'mapping confirm-dialog: does not say how the saving state is shown',
  ])
  assert.deepEqual(checkMappings([ok, ok], STARTER_SLOTS, lib).problems, ['mapping empty-state: mapped twice'])
})

test('slotReport: a mapping file named for another slot, and a broken page pattern, are problems', () => {
  const files = registryFiles(join(repo, 'starters/shadcn/registry'))
  files['mappings/hero.json'] = files['mappings/empty-state.json']
  files['page-patterns/bad.json'] = JSON.stringify({ id: 'bad', job: 'j', title: 't', slots: [{ slot: 'hero' }] })
  assert.deepEqual(slotReport(files).problems, [
    'mapping empty-state: mapped twice',
    'mappings/hero.json: names the slot empty-state; name the file after it',
    'page-patterns/bad.json: slots[0] (hero): there is no slot "hero"',
  ])
})

test('the pack build refuses bad slot data and builds the starter', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'slot-build-'))
  const build = (from: string) => spawnSync('node', ['--experimental-strip-types', '--no-warnings', join(repo, 'scripts/build-pack.ts'), '--from', from, '--out', join(tmp, 'pack')], { encoding: 'utf8' })
  try {
    const good = build(join(repo, 'starters/shadcn/registry'))
    assert.equal(good.status, 0, good.stderr)
    assert.match(good.stdout, /21 slots mapped, 10 with gaps/)
    cpSync(join(repo, 'starters/shadcn/registry'), join(tmp, 'registry'), { recursive: true })
    writeFileSync(join(tmp, 'registry/mappings/empty-state.json'), JSON.stringify({ ...mappingsOf(join(repo, 'starters/shadcn/registry')).find((m) => m.slot === 'empty-state'), components: [{ name: 'Empty', import: '@/components/ui' }] }))
    const bad = build(join(tmp, 'registry'))
    assert.equal(bad.status, 1)
    assert.match(bad.stderr, /Empty is not in the allowlist/)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})
