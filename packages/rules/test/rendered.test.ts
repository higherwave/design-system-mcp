// The rendered-page rules over hand-made snapshots: every number below is counted by hand from the snapshot, so a rule that drifts fails here before it reaches a page.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CORE_RULES, checkRuleParams, evaluate, RULE_PACK, runCustom, type CustomRule, type Snapshot } from '../src/rendered.ts'

const PALETTE = ['#ffffff', '#0f172a', '#2563eb', '#475569']
const clean = (): Snapshot => ({
  page: { lang: true, title: true, main: true, h1: 1 },
  texts: [{ sel: 'p', fg: '#0f172a', bg: '#ffffff', size: 16, bold: false, family: 'inter' }],
  colors: [{ value: '#0f172a', uses: 4 }, { value: '#ffffff', uses: 3 }],
  fonts: [{ family: 'inter', uses: 4 }],
  inlineStyles: 0,
  images: { total: 1, missingAlt: [] },
  controls: [{ sel: 'button.go', tag: 'button', kind: 'button', named: true, w: 96, h: 40, inline: false }],
  headings: [1, 2, 3],
  fakeControls: [],
  truncated: false,
})
const ids = (s: Snapshot) => evaluate(s, PALETTE, 'Inter, system-ui, sans-serif').findings.map((f) => f.rule)

test('a clean page has no findings and scores 100', () => {
  const r = evaluate(clean(), PALETTE, 'Inter, system-ui, sans-serif')
  assert.deepEqual(r.findings, [])
  assert.deepEqual([r.errors, r.warnings, r.score], [0, 0, 100])
})

test('every rule is in the published pack with a reason and a fix, and no finding names a rule that is not', () => {
  assert.equal(RULE_PACK, '1.3')
  assert.ok(CORE_RULES.length >= 10 && CORE_RULES.every((r) => r.reason.length > 40 && r.fix.length > 10))
  assert.equal(new Set(CORE_RULES.map((r) => r.id)).size, CORE_RULES.length)
  const s = clean()
  s.page = { lang: false, title: false, main: false, h1: 0 }
  s.images.missingAlt = ['img.hero']
  assert.ok(ids(s).every((id) => CORE_RULES.some((r) => r.id === id)))
})

test('text contrast: 4.5 to 1 for body text, 3 to 1 for large text, and a background we cannot measure is not guessed at', () => {
  const s = clean()
  s.texts = [
    { sel: 'p.grey', fg: '#999999', bg: '#ffffff', size: 16, bold: false, family: 'inter' }, // 2.8 to 1: fails
    { sel: 'h1.big', fg: '#767676', bg: '#ffffff', size: 32, bold: false, family: 'inter' }, // 4.5 to 1 and large: passes
    { sel: 'h2.light', fg: '#aaaaaa', bg: '#ffffff', size: 32, bold: false, family: 'inter' }, // 2.3 to 1, large still fails 3
    { sel: 'p.over-photo', fg: '#ffffff', bg: null, size: 16, bold: false, family: 'inter' }, // unknown background: skipped
    { sel: 'b.bold', fg: '#949494', bg: '#ffffff', size: 19, bold: true, family: 'inter' }, // 3.0 and large bold: passes
  ]
  const f = evaluate(s, PALETTE, 'Inter').findings.find((x) => x.rule === 'text-contrast')!
  assert.equal(f.count, 2)
  assert.equal(f.severity, 'error')
  assert.ok(f.examples[0].startsWith('p.grey: 2.8 to 1, needs 4.5') && f.examples[1].startsWith('h2.light'))
})

test('images, control names and the page language are errors', () => {
  const s = clean()
  s.images = { total: 3, missingAlt: ['img.a', 'img.b'] }
  s.controls.push({ sel: 'a.icon', tag: 'a', kind: 'link', named: false, w: 30, h: 30, inline: false }, { sel: 'input#q', tag: 'input', kind: 'field', named: false, w: 200, h: 40, inline: false })
  s.page.lang = false
  const r = evaluate(s, PALETTE, 'Inter')
  const by = Object.fromEntries(r.findings.map((f) => [f.rule, f.count]))
  assert.deepEqual(by, { 'image-alt': 2, 'control-name': 2, 'page-language': 1 })
  assert.equal(r.errors, 3)
  assert.equal(r.score, 100 - (15 + 2) - (15 + 2) - 15) // each error 15, plus 2 for each further instance
})

test('colors and fonts are held to the design system, generic families are fine, and the worst offenders are listed first', () => {
  const s = clean()
  s.colors = [{ value: '#0f172a', uses: 9 }, { value: '#ff00aa', uses: 2 }, { value: '#00ccff', uses: 7 }, { value: '#2563EB', uses: 1 }]
  s.fonts = [{ family: 'inter', uses: 5 }, { family: 'comic sans ms', uses: 2 }, { family: 'sans-serif', uses: 1 }, { family: 'system-ui', uses: 1 }]
  const r = evaluate(s, PALETTE, 'Inter, system-ui, sans-serif')
  const color = r.findings.find((f) => f.rule === 'off-palette-color')!
  assert.equal(color.count, 2, 'two colors are off the palette (an uppercase palette color still matches)')
  assert.deepEqual(color.examples, ['#00ccff (7 uses)', '#ff00aa (2 uses)'])
  assert.deepEqual(r.findings.find((f) => f.rule === 'off-palette-font')!.examples, ['comic sans ms (2 uses)'])
})

test('inline styles warn; fake controls, small targets (but not links inside a line of text), heading jumps and the page structure block', () => {
  const s = clean()
  s.inlineStyles = 7
  s.fakeControls = ['div.card', 'span.close']
  s.controls.push(
    { sel: 'button.tiny', tag: 'button', kind: 'button', named: true, w: 16, h: 16, inline: false }, // too small
    { sel: 'a.in-text', tag: 'a', kind: 'link', named: true, w: 40, h: 14, inline: true }, // small but inside a line of text: exempt
    { sel: 'input.edge', tag: 'input', kind: 'field', named: true, w: 24, h: 24, inline: false }, // exactly 24 by 24: passes
  )
  s.headings = [2, 4, 5, 1, 3]
  s.page = { lang: true, title: false, main: false, h1: 0 }
  const r = evaluate(s, PALETTE, 'Inter')
  const by = Object.fromEntries(r.findings.map((f) => [f.rule, f.count]))
  assert.deepEqual(by, { 'inline-style': 7, 'real-controls': 2, 'target-size': 1, 'heading-order': 3, 'page-structure': 3 })
  assert.deepEqual(r.findings.find((f) => f.rule === 'heading-order')!.examples, ['starts at heading 2', 'heading 2 to heading 4', 'heading 1 to heading 3'])
  assert.equal(r.errors, 4, 'the accessibility rules are errors (Block)')
  assert.equal(r.warnings, 1, 'inline styles are a warning (Warn)')
  const tightened = evaluate(s, PALETTE, 'Inter', { flags: { 'inline-style': 'block' } })
  assert.deepEqual([tightened.errors, tightened.warnings], [5, 0], 'a team can tighten a rule')
  const loosened = evaluate(s, PALETTE, 'Inter', { flags: { 'real-controls': 'warn' } })
  assert.equal(loosened.errors, 4, 'and cannot loosen one')
})

test('the score never goes below 0 and always counts a failing rule, however often it fails', () => {
  const s = clean()
  s.images = { total: 99, missingAlt: Array.from({ length: 99 }, (_, i) => `img.${i}`) }
  s.controls = Array.from({ length: 50 }, (_, i) => ({ sel: `a.${i}`, tag: 'a', kind: 'link' as const, named: false, w: 10, h: 10, inline: false }))
  s.page = { lang: false, title: false, main: false, h1: 0 }
  s.inlineStyles = 400
  s.fakeControls = Array.from({ length: 30 }, (_, i) => `div.${i}`)
  const r = evaluate(s, PALETTE, 'Inter')
  assert.ok(r.score >= 0 && r.score < 20)
  // a page with one instance costs less than a page with six
  const one = clean()
  one.images = { total: 1, missingAlt: ['img.a'] }
  const six = clean()
  six.images = { total: 6, missingAlt: ['a', 'b', 'c', 'd', 'e', 'f'] }
  assert.ok(evaluate(six, PALETTE, 'Inter').score < evaluate(one, PALETTE, 'Inter').score)
})

test('an owner’s rule templates, counted by hand: each flags exactly what it says and passes the rest', () => {
  const s = clean()
  s.texts = [
    { sel: 'p.small', fg: '#0f172a', bg: '#ffffff', size: 11, bold: false, family: 'inter' },
    { sel: 'p.body', fg: '#0f172a', bg: '#ffffff', size: 16, bold: false, family: 'inter' },
    { sel: 'p.mid', fg: '#767676', bg: '#ffffff', size: 16, bold: false, family: 'inter' }, // 4.5 to 1: passes the core rule, fails a 7 to 1 rule
  ]
  s.controls = [
    { sel: 'button.a', tag: 'button', kind: 'button', named: true, w: 30, h: 30, inline: false }, // 30: passes 24, fails 44
    { sel: 'button.b', tag: 'button', kind: 'button', named: true, w: 48, h: 48, inline: false },
    { sel: 'a.text', tag: 'a', kind: 'link', named: true, w: 20, h: 14, inline: true }, // in a line of text: exempt
  ]
  s.inlineStyles = 3
  s.page.h1 = 2
  s.fonts = [{ family: 'inter', uses: 5 }, { family: 'georgia', uses: 2 }, { family: 'sans-serif', uses: 1 }]
  s.colors = [{ value: '#FF0000', uses: 4 }, { value: '#0f172a', uses: 9 }]
  const rule = (template: string, params: Record<string, number | string[]>): CustomRule => ({ id: 'r1', name: 'Mine', template, params, severity: 'warning', product: null })
  const hits = (template: string, params: Record<string, number | string[]>) => runCustom(rule(template, params), s)
  assert.equal(hits('min-text-size', { px: 14 })!.count, 1)
  assert.equal(hits('min-text-size', { px: 10 }), null)
  assert.equal(hits('min-contrast', { ratio: 7 })!.count, 1, 'only the grey line is under 7 to 1')
  assert.equal(hits('min-target-size', { px: 44 })!.count, 1, 'the 30 by 30 button; the in-text link is exempt')
  assert.equal(hits('min-target-size', { px: 24 }), null)
  assert.equal(hits('max-inline-styles', { n: 0 })!.count, 1)
  assert.equal(hits('max-inline-styles', { n: 3 }), null, 'at most 3 means 3 is fine')
  assert.equal(hits('one-h1', {})!.examples[0], '2 heading 1s')
  assert.deepEqual(hits('allowed-fonts', { fonts: ['inter'] })!.examples, ['georgia (2 uses)'], 'a generic family is always fine')
  assert.equal(hits('allowed-fonts', { fonts: ['inter', 'georgia'] }), null)
  assert.deepEqual(hits('deny-colors', { colors: ['#ff0000'] })!.examples, ['#FF0000 (4 uses)'], 'colors match whatever the case')
  const f = hits('min-text-size', { px: 14 })!
  assert.deepEqual([f.rule, f.title, f.severity], ['custom:r1', 'Mine', 'warning'])
})

test('rule parameters are checked and tidied before a rule is saved', () => {
  assert.deepEqual(checkRuleParams('min-text-size', { px: '14' }), { ok: true, params: { px: 14 } })
  assert.equal(checkRuleParams('min-text-size', { px: 3 }).ok, false)
  assert.equal(checkRuleParams('min-text-size', {}).ok, false)
  assert.equal(checkRuleParams('nope', {}).ok, false)
  assert.deepEqual(checkRuleParams('deny-colors', { colors: '#FF0000, #00ff00\n#ff0000' }), { ok: true, params: { colors: ['#ff0000', '#00ff00'] } })
  assert.equal(checkRuleParams('deny-colors', { colors: ['red'] }).ok, false)
  assert.deepEqual(checkRuleParams('allowed-fonts', { fonts: ['Inter', ' Georgia '] }), { ok: true, params: { fonts: ['inter', 'georgia'] } })
  assert.deepEqual(checkRuleParams('one-h1', { junk: 1 }), { ok: true, params: {} })
})

test('an owner’s rule is scoped to a product, and can be switched off', () => {
  const s = clean()
  s.inlineStyles = 2
  const mine: CustomRule = { id: 'x', name: 'No inline styles', template: 'max-inline-styles', params: { n: 0 }, severity: 'error', product: 'Anchor' }
  const base = evaluate(s, PALETTE, 'Inter')
  assert.equal(evaluate(s, PALETTE, 'Inter', { custom: [mine], product: 'Other' }).score, base.score, 'another product: the rule does not apply')
  assert.equal(evaluate(s, PALETTE, 'Inter', { custom: [{ ...mine, enabled: false }], product: 'Anchor' }).score, base.score, 'switched off')
  const on = evaluate(s, PALETTE, 'Inter', { custom: [mine], product: 'Anchor' })
  assert.deepEqual([on.errors, on.score], [base.errors + 1, base.score - 15])
})

test('charts: a name and a summary or table, words for two or more colours, bars from zero, five slices at most', () => {
  const s = clean()
  const good = { sel: 'figure.ok', named: true, alternative: true, colours: 2, legend: 2, bars: { count: 4, base: 0 }, slices: 0 }
  s.charts = [
    good,
    { ...good, sel: 'svg.bare', named: false, alternative: false, legend: 0, bars: { count: 6, base: 50 } }, // no name, no summary, 2 colours no legend, bars from 50
    { ...good, sel: 'svg.pie', bars: null, slices: 7, colours: 7, legend: 7 }, // seven slices
    { ...good, sel: 'canvas.one', alternative: false, colours: 0, legend: 0, bars: null }, // named, but no summary or table
    { ...good, sel: 'svg.axisless', bars: { count: 3, base: null } }, // no axis label at the base: not guessed at
  ]
  const r = evaluate(s, PALETTE, 'Inter, system-ui, sans-serif')
  const by = (id: string) => r.findings.find((f) => f.rule === id)
  assert.deepEqual(by('chart-text-alternative')?.examples, ['svg.bare: no name, no summary or table', 'canvas.one: no summary or table'])
  assert.equal(by('chart-text-alternative')?.severity, 'error')
  assert.deepEqual(by('chart-legend')?.examples, ['svg.bare: 2 colours and no legend'])
  assert.deepEqual(by('bars-from-zero')?.examples, ['svg.bare: bars start at 50'])
  assert.deepEqual(by('pie-slices')?.examples, ['svg.pie: 7 slices'])
  // A snapshot from before pack 1.1 has no charts: nothing is found and nothing is guessed.
  const old = clean()
  delete old.charts
  assert.ok(!evaluate(old, PALETTE, 'Inter').findings.some((f) => f.rule.startsWith('chart') || f.rule === 'bars-from-zero' || f.rule === 'pie-slices'))
})

test('non-text contrast: a pale field border and a faint or missing focus ring are found; a dark border, a fill and the browser ring pass', () => {
  const s = clean()
  s.fields = [
    { sel: 'input.pale', edge: '#e0e0e0', fill: null, around: '#ffffff' }, // 1.3 to 1
    { sel: 'input.bare', edge: null, fill: null, around: '#ffffff' },
    { sel: 'input.dark', edge: '#8d8d8d', fill: null, around: '#ffffff' }, // 3.3 to 1
    { sel: 'input.fill', edge: '#e0e0e0', fill: '#525252', around: '#ffffff' }, // the fill is enough
    { sel: 'input.photo', edge: null, fill: null, around: null }, // a picture behind it cannot be measured
  ]
  s.focus = [
    { sel: 'a.faint', ring: '#bbd0ff', around: '#ffffff' },
    { sel: 'button.none', ring: null, around: '#ffffff' },
    { sel: 'button.ok', ring: '#0f62fe', around: '#ffffff' },
  ]
  const f = evaluate(s, PALETTE, 'Inter, system-ui, sans-serif').findings.find((x) => x.rule === 'non-text-contrast')!
  assert.equal(f.count, 4)
  assert.equal(f.severity, 'warning', 'Warn for the first release')
  assert.deepEqual(f.examples, ['input.pale: border or fill 1.3 to 1, needs 3', 'input.bare: no border or fill, needs 3', 'a.faint: focus ring 1.5 to 1, needs 3', 'button.none: no visible focus mark'])
  assert.deepEqual(ids(clean()), [], 'older snapshots, with no fields or focus facts, find nothing')
})

test('non-text contrast (pack 1.3): a faint switch or checkbox, a background-only focus change that cannot be seen, and a chart mark that fades into its background are found; strong ones pass', () => {
  const base = clean()
  const run = (over: Record<string, unknown>) => evaluate({ ...base, ...over } as Snapshot, PALETTE, 'Inter, system-ui, sans-serif').findings.find((x) => x.rule === 'non-text-contrast')
  assert.equal(run({ toggles: [{ sel: 'button.switch', kind: 'switch', on: false, edge: '#767676', fill: null, around: '#ffffff' }, { sel: 'input.box', kind: 'checkbox', on: true, edge: null, fill: '#2563eb', around: '#ffffff' }] }), undefined)
  const toggles = run({ toggles: [{ sel: 'button.switch', kind: 'switch', on: false, edge: '#e5e7eb', fill: null, around: '#ffffff' }, { sel: 'input.box', kind: 'checkbox', on: null, edge: null, fill: null, around: '#ffffff' }] })!
  assert.equal(toggles.count, 2)
  assert.match(toggles.examples[0], /button\.switch \(switch, off\): border or fill 1\.2 to 1, needs 3/)
  assert.match(toggles.examples[1], /input\.box \(checkbox\): no border or fill/)
  // A background change as the only focus mark: read against the unfocused background, not the page.
  assert.equal(run({ focus: [{ sel: 'a.row', ring: '#1d4ed8', around: '#ffffff', change: true }] }), undefined, 'a dark blue against white passes')
  const shift = run({ focus: [{ sel: 'a.row', ring: '#f1f5f9', around: '#ffffff', change: true }] })!
  assert.match(shift.examples[0], /a\.row: focus colour change 1\.1 to 1, needs 3/)
  const marks = run({ charts: [{ sel: 'svg.chart', named: true, alternative: true, colours: 2, legend: 2, bars: null, slices: 0, markColours: ['#2563eb', '#fde68a'], around: '#ffffff' }] })!
  assert.match(marks.examples[0], /svg\.chart: a mark in #fde68a below 3 to 1 on the chart background/)
  assert.equal(run({ charts: [{ sel: 'svg.chart', named: true, alternative: true, colours: 1, legend: 0, bars: null, slices: 0 }] }), undefined, 'older snapshots without marks find nothing')
})
