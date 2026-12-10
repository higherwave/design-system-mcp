// Slots and page patterns: the starter set is the decided 18 and well formed, the starter pattern is valid, and validatePattern catches
// every way a pattern can fail to render in a system. Packs carry page patterns and mappings as data.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { STARTER_PATTERNS, STARTER_SLOTS, slotsUsed, validatePattern, validateSlots, type PagePattern, type Slot, type SlotMapping } from '@higherwave/design-rules'
import { readPack, writePack } from '@higherwave/design-rules/pack'

const pattern = (slots: PagePattern['slots']): PagePattern => ({ id: 'p', job: 'A job', title: 'A page', slots })

test('the starter slots are the 18 decided for the first release, grouped by job', () => {
  assert.deepEqual(STARTER_SLOTS.map((s) => s.id).sort(), [
    'bulk-action-table', 'choice-cards', 'confirm-dialog', 'data-table', 'detail-panel', 'edit-bar', 'empty-state', 'expandable-table', 'filter-rail',
    'form-section', 'inline-notice', 'key-figures', 'loading-skeleton', 'page-banner', 'page-title-region', 'people-and-roles', 'setup-wizard', 'status-card-grid',
  ])
  assert.deepEqual(validateSlots(STARTER_SLOTS), [])
  // Every list a person scans must be able to show empty, loading and many: the states previews switch between.
  for (const id of ['data-table', 'expandable-table', 'bulk-action-table']) {
    const s = STARTER_SLOTS.find((x) => x.id === id)!
    for (const state of ['empty', 'loading', 'error', 'many'] as const) assert.ok(s.states.includes(state), `${id} shows ${state}`)
  }
})

test('validateSlots refuses a bad id, a duplicate, an unknown state or group, and a slot with no job, states or accessibility requirements', () => {
  const bad = [
    { id: 'Bad_Id', group: 'orient', job: 'x', props: {}, states: ['default'], a11y: ['x'] },
    { id: 'twice', group: 'orient', job: 'x', props: {}, states: ['default'], a11y: ['x'] },
    { id: 'twice', group: 'nowhere', job: '', props: { p: { type: 'enum', values: [], description: '' } }, states: ['sleeping'], a11y: [] },
  ] as unknown as Slot[]
  assert.deepEqual(validateSlots(bad), [
    'slot Bad_Id: the id must be lower-case words joined by hyphens',
    'slot twice: defined twice',
    'slot twice: says no job',
    'slot twice: group "nowhere" is not one of orient, find-and-compare, understand, decide-and-approve, create-and-edit, collaborate-and-administer, states',
    'slot twice: state "sleeping" is not one of default, empty, loading, error, many, selected, expanded, disabled, open, closed, dirty, saving, done',
    'slot twice: lists no accessibility requirements',
    'slot twice: prop p has no description',
    'slot twice: prop p is an enum with no values',
  ])
})

test('the starter pattern is valid, and says which slots a system must map before it renders there', () => {
  const [review] = STARTER_PATTERNS
  assert.deepEqual(validatePattern(review, STARTER_SLOTS), [])
  assert.deepEqual(slotsUsed(review), ['page-title-region', 'page-banner', 'key-figures', 'filter-rail', 'bulk-action-table', 'detail-panel', 'inline-notice', 'form-section', 'confirm-dialog'])
})

test('validatePattern names every way a pattern cannot render: unknown slot or prop, a missing required prop, a wrong value, a bad binding, children where none fit', () => {
  const problems = validatePattern(pattern([
    { slot: 'hero-carousel' },
    { slot: 'page-banner', props: { kind: 'loud', title: 42, message: { $data: 'not a path' }, colour: 'red' } },
    { slot: 'data-table', props: { columns: [{ key: 'a' }], rows: 'all of them' } },
    { slot: 'empty-state', props: { title: 'Nothing', message: 'Add one' }, children: [{ slot: 'empty-state' }] },
    { slot: 'detail-panel', area: 'footer' as never, props: { title: 'Item' }, children: [{ slot: 'inline-notice', props: { kind: 'info' } }] },
  ]), STARTER_SLOTS)
  assert.deepEqual(problems, [
    'slots[0] (hero-carousel): there is no slot "hero-carousel"',
    'slots[1] (page-banner): there is no prop "colour"',
    'slots[1] (page-banner): kind must be one of info, success, warning, error',
    'slots[1] (page-banner): title must be text',
    'slots[1] (page-banner): message binds to "not a path", which is not a data path like "requests" or "account.owner"',
    'slots[2] (data-table): columns[0]: label is required',
    'slots[2] (data-table): rows must be a list of rows',
    'slots[3] (empty-state): empty-state cannot hold other slots',
    'slots[4] (detail-panel): area "footer" is not header, main or aside',
    'slots[4] (detail-panel).children[0] (inline-notice): message is required',
  ])
  assert.deepEqual(validatePattern({ id: 'Not ok', job: '', title: '', slots: [] }, STARTER_SLOTS), [
    'the pattern id must be lower-case words joined by hyphens', 'the pattern says no job', 'the pattern has no title', 'the pattern places no slots',
  ])
})

test('a required prop can be bound to data instead of written in, and a binding stands in for a whole list', () => {
  assert.deepEqual(validatePattern(pattern([{ slot: 'data-table', props: { columns: { $data: 'cols' }, rows: { $data: 'rows' } } }]), STARTER_SLOTS), [])
})

test('a pack carries page patterns and mappings as data, read back as they were written', () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'slots-pack-')), 'pack')
  const mapping: SlotMapping = { slot: 'data-table', components: [{ name: 'DataTable', import: '@carbon/react' }], props: { columns: 'headers', rows: 'rows' }, states: { default: 'The table' }, gaps: [], confirmedBy: null }
  writePack(dir, {
    'profile.json': '{"name":"Acme","library":{"package":"@acme/ui"},"tokens":{"prefix":"--a-","typeMixin":"type","section":"acme"}}',
    'components.json': '{"allowed":[]}', 'tokens.json': '{}',
    'page-patterns/review-a-list.json': JSON.stringify(STARTER_PATTERNS[0]),
    'mappings/data-table.json': JSON.stringify(mapping),
  }, { name: 'Acme', version: '1.0.0' })
  const pack = readPack(dir)
  assert.deepEqual(pack.pagePatterns, [STARTER_PATTERNS[0]])
  assert.deepEqual(pack.mappings, [mapping])
  assert.deepEqual(pack.patterns, [])
})
