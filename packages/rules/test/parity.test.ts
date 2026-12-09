// Until apps install this package instead of pinning loose files, three of those files stay where apps fetch them from: lib/validateRules.ts,
// scripts/check-tokens.mjs and scripts/check-contrast.mjs. These tests keep the old files and the package giving the same answers, so neither can drift.
// Remove them, and the old files, once no app's rules:sync reads those paths.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkContrast, checkTokens, contrastRatio } from '@higherwave/design-rules'

const repo = (path: string) => new URL(`../../../${path}`, import.meta.url)
const read = (path: string) => readFileSync(repo(path), 'utf8')

test('lib/validateRules.ts is the same file as the package’s source rules', () => {
  assert.equal(read('lib/validateRules.ts'), read('packages/rules/src/source.ts'), 'edit packages/rules/src/source.ts, then copy it to lib/validateRules.ts')
})

type Run = { ok: boolean; out: string }
const script = (name: string, theme: string, tokens: string): Run => {
  try {
    return { ok: true, out: execFileSync('node', [repo(`scripts/${name}`).pathname, theme, tokens], { encoding: 'utf8', stdio: 'pipe' }) }
  } catch (e: any) {
    return { ok: false, out: String(e.stderr) }
  }
}
// The scripts print one problem per indented line after a heading; the functions return the same lines.
const problemLines = (r: Run) => (r.ok ? [] : r.out.split('\n').filter((l) => l.startsWith('  ')).map((l) => l.trim()))

function compare(themeText: string, tokens: Record<string, any>, profile?: Record<string, any>) {
  const dir = mkdtempSync(join(tmpdir(), 'rules-parity-'))
  const theme = join(dir, 'theme.scss')
  writeFileSync(theme, themeText)
  writeFileSync(join(dir, 'tokens.json'), JSON.stringify(tokens))
  if (profile) writeFileSync(join(dir, 'profile.json'), JSON.stringify(profile))
  const t = script('check-tokens.mjs', theme, join(dir, 'tokens.json'))
  const fT = checkTokens(themeText, tokens, profile as any)
  assert.equal(fT.ok, t.ok, `tokens verdict: ${t.out}`)
  // One deliberate difference: the old script always names airtable.color in its advice; the package names the profile's own section.
  const section = (profile as any)?.tokens?.section ?? 'airtable'
  assert.deepEqual(fT.problems, problemLines(t).map((l) => l.replace('add it to airtable.color', `add it to ${section}.color`)))
  const c = script('check-contrast.mjs', theme, join(dir, 'tokens.json'))
  const fC = checkContrast(themeText, tokens, profile as any)
  assert.equal(fC.ok, c.ok, `contrast verdict: ${c.out}`)
  assert.deepEqual(fC.problems, problemLines(c))
  if (c.ok) assert.match(c.out, new RegExp(`${fC.passing} of ${fC.total} pairs pass`))
}

const ACME_PROFILE = { tokens: { prefix: '--acme-', section: 'acme' } }
const ACME_TOKENS = {
  acme: {
    color: [{ token: '--acme-ink' }, { token: '--acme-paper' }],
    pxToSpace: { map: { '100': '--acme-layer-top' } },
    fromPrototype: { map: [{ hex: '#101010', token: '--acme-ink', exact: true }] },
    contrast: [{ fg: '--acme-ink', bg: '--acme-paper', min: 4.5, use: 'body text' }],
  },
}

test('the token and contrast checks agree with the old scripts, passing and failing', () => {
  compare(':root { --acme-ink: #101010; --acme-paper: #ffffff; --acme-layer-top: 100; }', ACME_TOKENS, ACME_PROFILE)
  compare(':root { --acme-ink: #cccccc; --acme-paper: #ffffff; --acme-layer-top: 100; --acme-extra: #ff0000; }', ACME_TOKENS, ACME_PROFILE)
  compare(':root { --acme-ink: #101010; --acme-ink: #202020; --acme-paper: var(--acme-ink); }', ACME_TOKENS, ACME_PROFILE)
  const known = structuredClone(ACME_TOKENS)
  known.acme.contrast[0] = { ...known.acme.contrast[0], known: 'decided by the design owner' } as any
  compare(':root { --acme-ink: #101010; --acme-paper: #ffffff; --acme-layer-top: 100; }', known, ACME_PROFILE)
  compare(':root { --acme-ink: #cccccc; --acme-paper: #ffffff; --acme-layer-top: 100; }', known, ACME_PROFILE)
})

test('this repo’s own registry gives the same answers both ways against the app’s stylesheet, when the app is checked out beside it', (t) => {
  const theme = process.env.APP_THEME ?? repo('../apptest1/src/theme.scss').pathname
  if (!existsSync(theme)) return t.skip('no app stylesheet (set APP_THEME)')
  const tokens = JSON.parse(read('registry/tokens.json'))
  const profile = JSON.parse(read('registry/profile.json'))
  compare(readFileSync(theme, 'utf8'), tokens, profile)
})

test('contrast ratio: black on white is 21, a colour on itself is 1, anything not #rrggbb counts as black', () => {
  assert.equal(Math.round(contrastRatio('#000000', '#ffffff') * 100) / 100, 21)
  assert.equal(contrastRatio('#2563eb', '#2563eb'), 1)
  assert.equal(contrastRatio('red', '#000000'), 1)
})
