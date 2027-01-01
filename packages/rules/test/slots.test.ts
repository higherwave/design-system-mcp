// Slots and page patterns: the starter set is the decided 18 and well formed, the starter pattern is valid, and validatePattern catches
// every way a pattern can fail to render in a system. Packs carry page patterns and mappings as data.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CHART_CONTRACT, STARTER_PATTERNS, STARTER_SLOTS, bindPattern, chartSlot, slotsUsed, validatePattern, validateSlots, type PagePattern, type Slot, type SlotMapping } from '@higherwave/design-rules'
import { readPack, writePack } from '@higherwave/design-rules/pack'

const pattern = (slots: PagePattern['slots']): PagePattern => ({ id: 'p', job: 'A job', title: 'A page', slots })

test('the starter slots are the 18 decided for the first release, step-card and side-nav (added Dec 15, 2026), the filter bar, collapsible card and form dialog (Dec 31, 2026) and the chart slots, grouped by job', () => {
  assert.deepEqual(STARTER_SLOTS.filter((s) => !s.chart).map((s) => s.id).sort(), [
    'bulk-action-table', 'choice-cards', 'collapsible-card', 'confirm-dialog', 'data-table', 'detail-panel', 'edit-bar', 'empty-state', 'expandable-table', 'filter-bar', 'filter-rail',
    'form-dialog', 'form-section', 'inline-notice', 'key-figures', 'loading-skeleton', 'page-banner', 'page-title-region', 'setup-wizard', 'side-nav', 'status-card-grid', 'step-card',
  ])
  assert.deepEqual(STARTER_SLOTS.filter((s) => s.chart).map((s) => s.id), ['trend-over-time', 'compare-categories', 'part-of-whole'])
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

// The gate pattern's data, as a preview's fixtures would give it.
const reviewData = () => ({
  notice: { title: 'Two requests are past due', message: 'Decide on them today or hand them to someone who can.' },
  figures: [{ label: 'Waiting', value: '12' }, { label: 'Past due', value: '2', trend: 'up', change: '+1' }],
  facets: [{ id: 'status', label: 'Status', options: [{ value: 'open', label: 'Open', count: 9 }] }],
  applied: [{ facet: 'status', value: 'open' }],
  requests: [{ id: 'r1', title: 'Extend the trial', owner: 'Sam Rivera', status: 'Open', updated: '2026-12-01' }],
  selected: { title: 'Extend the trial', open: true, note: 'The account renews in three weeks.' },
  confirm: { message: 'Rejected requests go back to their owners.', open: false },
})

test('bindPattern fills every binding of the gate pattern and the result meets the slot contracts', () => {
  const [pattern] = STARTER_PATTERNS
  const before = JSON.stringify(pattern)
  const { pattern: bound, problems } = bindPattern(pattern, reviewData(), STARTER_SLOTS)
  assert.deepEqual(problems, [])
  assert.equal(JSON.stringify(pattern), before, 'the pattern itself is not changed')
  assert.ok(!JSON.stringify(bound).includes('$data'), 'no binding is left')
  const panel = bound.slots.find((n) => n.slot === 'detail-panel')!
  assert.equal(panel.props!.open, true)
  assert.equal(panel.children![0].props!.message, 'The account renews in three weeks.')
})

test('bindPattern names data that is missing or the wrong shape', () => {
  const data: Record<string, unknown> = reviewData()
  delete (data.notice as Record<string, unknown>).title
  data.requests = 'not rows'
  const { problems } = bindPattern(STARTER_PATTERNS[0], data, STARTER_SLOTS)
  assert.ok(problems.some((p) => p.includes('page-banner') && p.includes('nothing at "notice.title"')), problems.join('\n'))
  assert.ok(problems.some((p) => p.includes('bulk-action-table') && p.includes('rows must be a list of rows')), problems.join('\n'))
})

test('a chart slot carries the whole chart contract: title, summary, units, series, rows, the four states and every requirement', () => {
  const trend = chartSlot({ id: 'trend-over-time', group: 'understand', job: 'See how a number is changing', props: { target: { type: 'number', description: 'A goal line' } }, states: ['default', 'many'], a11y: ['The target line is named in the legend'] })
  assert.deepEqual(validateSlots([trend]), [])
  assert.equal(trend.section, 'data-visualization')
  assert.deepEqual(Object.keys(trend.props), [...Object.keys(CHART_CONTRACT.props), 'target'])
  assert.deepEqual(trend.states, ['default', 'empty', 'loading', 'error', 'many'])
  assert.ok(trend.a11y.includes('The same numbers as a table ("Show as table"), with the units in the column headers'))
  // Dropping part of the contract is refused, so no chart ships without its table, its summary or its states.
  const { summary: _s, ...rest } = trend.props
  const broken: Slot = { ...trend, props: { ...rest, units: { type: 'text', description: 'Optional now' } }, states: ['default'], a11y: ['Something else'] }
  const problems = validateSlots([broken])
  assert.ok(problems.includes("slot trend-over-time: a chart needs the contract's summary prop"), problems.join(' | '))
  assert.ok(problems.includes("slot trend-over-time: prop units must be the contract's (text, required)"))
  assert.ok(problems.includes('slot trend-over-time: a chart shows the empty state'))
  assert.ok(problems.some((p) => p.includes('keeps the contract\'s requirement "The same numbers as a table')))
  assert.deepEqual(validateSlots([{ ...trend, section: 'slots' }]), ['slot trend-over-time: a chart is listed under data-visualization'])
})

test('key figures and the charts are listed under data visualization; every other starter slot under slots', () => {
  assert.deepEqual(STARTER_SLOTS.filter((s) => s.section === 'data-visualization').map((s) => s.id), ['key-figures', 'trend-over-time', 'compare-categories', 'part-of-whole'])
  assert.equal(STARTER_SLOTS.length, 25)
  for (const s of STARTER_SLOTS.filter((x) => x.chart)) for (const st of ['default', 'empty', 'loading', 'error'] as const) assert.ok(s.states.includes(st), `${s.id} shows ${st}`)
})

test('the starter patterns are review-a-list and monitor-performance, and each is valid', () => {
  assert.deepEqual(STARTER_PATTERNS.map((p) => p.id), ['review-a-list', 'monitor-performance'])
  for (const p of STARTER_PATTERNS) assert.deepEqual(validatePattern(p, STARTER_SLOTS), [], p.id)
  assert.deepEqual(slotsUsed(STARTER_PATTERNS[1]).sort(), ['compare-categories', 'data-table', 'key-figures', 'page-title-region', 'part-of-whole', 'trend-over-time'])
})
