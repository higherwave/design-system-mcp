// The token and contrast checks: what they find and what they let through, in another design system's vocabulary (prefix and section come
// from the profile), and this repo's registry against the app's stylesheet when the app is checked out beside it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { checkContrast, checkTokens, contrastRatio } from '@higherwave/design-rules'

const repo = (path: string) => new URL(`../../../${path}`, import.meta.url)
const read = (path: string) => readFileSync(repo(path), 'utf8')

const ACME_PROFILE = { tokens: { prefix: '--acme-', section: 'acme' } }
const ACME_TOKENS = {
  acme: {
    color: [{ token: '--acme-ink' }, { token: '--acme-paper' }],
    pxToSpace: { map: { '100': '--acme-layer-top' } },
    fromPrototype: { map: [{ hex: '#101010', token: '--acme-ink', exact: true }] },
    contrast: [{ fg: '--acme-ink', bg: '--acme-paper', min: 4.5, use: 'body text' }],
  },
}
const GOOD = ':root { --acme-ink: #101010; --acme-paper: #ffffff; --acme-layer-top: 100; }'

test('tokens: a stylesheet that matches the registry passes', () => {
  assert.deepEqual(checkTokens(GOOD, ACME_TOKENS, ACME_PROFILE), { ok: true, problems: [], named: 3, mapped: 1 })
})

test('tokens: an unregistered colour, a changed prototype mapping and a missing token each fail, named in the profile’s section', () => {
  const r = checkTokens(':root { --acme-ink: #cccccc; --acme-paper: #ffffff; --acme-extra: #ff0000; }', ACME_TOKENS, ACME_PROFILE)
  assert.equal(r.ok, false)
  assert.deepEqual(r.problems, [
    'registry names --acme-layer-top, which theme.scss does not define',
    'fromPrototype #101010 -> --acme-ink: theme.scss has #cccccc',
    '--acme-extra is defined in theme.scss but is not in the registry: add it to acme.color with its use',
  ])
})

test('tokens: a token defined twice with different values fails', () => {
  const r = checkTokens(':root { --acme-ink: #101010; --acme-ink: #202020; --acme-paper: var(--acme-ink); --acme-layer-top: 100; }', ACME_TOKENS, ACME_PROFILE)
  assert.equal(r.ok, false)
  assert.ok(r.problems.some((p) => p.includes('--acme-ink')), r.problems.join('\n'))
})

test('contrast: a readable pair passes, an unreadable one fails with its ratio and use', () => {
  assert.deepEqual(checkContrast(GOOD, ACME_TOKENS, ACME_PROFILE), { ok: true, problems: [], known: [], passing: 1, total: 1 })
  const bad = checkContrast(':root { --acme-ink: #cccccc; --acme-paper: #ffffff; }', ACME_TOKENS, ACME_PROFILE)
  assert.deepEqual(bad.problems, ['--acme-ink on --acme-paper: 1.61:1, needs 4.5:1 (body text)'])
})

test('contrast: a pair the design owner accepted is reported as known, and flagged once it passes', () => {
  const known = structuredClone(ACME_TOKENS)
  ;(known.acme.contrast[0] as any).known = 'decided by the design owner'
  const failing = checkContrast(':root { --acme-ink: #cccccc; --acme-paper: #ffffff; }', known, ACME_PROFILE)
  assert.equal(failing.ok, true)
  assert.equal(failing.known.length, 1)
  const passing = checkContrast(GOOD, known, ACME_PROFILE)
  assert.deepEqual(passing.problems, ['--acme-ink on --acme-paper now passes (19.03:1): remove "known" from the registry'])
})

test('this repo’s registry matches the app’s stylesheet, when the app is checked out beside it', (t) => {
  const theme = process.env.APP_THEME ?? repo('../apptest1/src/theme.scss').pathname
  if (!existsSync(theme)) return t.skip('no app stylesheet (set APP_THEME)')
  const tokens = JSON.parse(read('registry/tokens.json'))
  const profile = JSON.parse(read('registry/profile.json'))
  const scss = readFileSync(theme, 'utf8')
  assert.deepEqual(checkTokens(scss, tokens, profile).problems, [])
  assert.deepEqual(checkContrast(scss, tokens, profile).problems, [])
})

test('contrast ratio: black on white is 21, a colour on itself is 1, anything not #rrggbb counts as black', () => {
  assert.equal(Math.round(contrastRatio('#000000', '#ffffff') * 100) / 100, 21)
  assert.equal(contrastRatio('#2563eb', '#2563eb'), 1)
  assert.equal(contrastRatio('red', '#000000'), 1)
})
