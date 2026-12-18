// The design-rules command: what it checks, what it refuses, its exit codes, and that --json carries results only (never the code).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writePack } from '@higherwave/design-rules/pack'
import { countOf, run } from '../src/cli.ts'

const repo = (path: string) => new URL(`../../../${path}`, import.meta.url).pathname
const registry = (name: string) => readFileSync(repo(`registry/${name}`), 'utf8')

const ACME_PROFILE = {
  name: 'Acme', library: { package: '@carbon/react' }, defaultMode: 'enforce',
  tokens: { prefix: '--acme-', typeMixin: 'role', section: 'acme' },
  components: { restricted: [] },
}
const ACME_TOKENS = {
  acme: {
    color: [{ token: '--acme-ink' }, { token: '--acme-paper' }],
    pxToSpace: { map: {} },
    fromPrototype: { map: [{ hex: '#101010', token: '--acme-ink', exact: true }] },
    contrast: [{ fg: '--acme-ink', bg: '--acme-paper', min: 4.5, use: 'body text' }],
  },
}
const CLEAN = `import { Button } from '@carbon/react'\nexport const Ok = () => <Button>Save</Button>\n`
const DIRTY = `export const Bad = () => <div style={{ color: '#ff00aa', padding: '13px' }}>Secret pricing</div>\n`

/** An app folder with a pack, a config, and source files. Returns its path. */
function app(files: Record<string, string>, config: Record<string, unknown> | null = { pack: 'pack' }, pack = acmePack()) {
  const dir = mkdtempSync(join(tmpdir(), 'design-rules-cli-'))
  writePack(join(dir, 'pack'), pack, { name: 'Acme', version: '2.0.0', source: { repo: 'acme/design', commit: 'abc1234def' } })
  if (config) writeFileSync(join(dir, 'design-rules.config.json'), JSON.stringify(config))
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
  return dir
}
function acmePack(): Record<string, string> {
  return {
    'profile.json': JSON.stringify(ACME_PROFILE),
    'components.json': JSON.stringify({ allowed: [{ name: 'Button' }, { name: 'Tabs' }] }),
    'tokens.json': JSON.stringify(ACME_TOKENS),
  }
}

test('check passes clean source and fails a planted violation, with exit codes 0 and 1', () => {
  const dir = app({ 'src/Ok.tsx': CLEAN })
  const ok = run(['check'], dir)
  assert.equal(ok.code, 0)
  assert.match(ok.out, /Rules: Acme 2\.0\.0 \(pack [0-9a-f]{12}\)/)
  assert.match(ok.out, /1 of 1 files pass/)

  writeFileSync(join(dir, 'src', 'Bad.tsx'), DIRTY)
  const bad = run(['check'], dir)
  assert.equal(bad.code, 1)
  assert.match(bad.out, /FAIL {2}src\/Bad\.tsx/)
  assert.match(bad.out, /no-inline-hex-colors \(lines 1\)/)
  assert.match(bad.out, /1 of 2 files pass/)
})

test('--json is results only: rule, file, line numbers and counts, never a line of the code', () => {
  const dir = app({ 'src/Bad.tsx': DIRTY, 'src/Ok.tsx': CLEAN })
  const r = run(['check', '--json'], dir)
  assert.equal(r.code, 1)
  const out = JSON.parse(r.out)
  assert.deepEqual(Object.keys(out).sort(), ['byRule', 'failed', 'files', 'findings', 'modes', 'pack', 'passed', 'warned'])
  assert.equal(out.pack.name, 'Acme')
  assert.equal(out.files, 2)
  assert.equal(out.failed, 1)
  for (const f of out.findings) assert.deepEqual(Object.keys(f).sort(), ['count', 'file', 'lines', 'mode', 'rule'])
  assert.deepEqual(out.findings.find((f: { rule: string }) => f.rule === 'no-inline-hex-colors'), { rule: 'no-inline-hex-colors', mode: 'enforce', file: 'src/Bad.tsx', lines: [1], count: 1 })
  assert.equal(out.byRule['no-inline-style'], 1)
  for (const secret of ['#ff00aa', '13px', 'Secret pricing', 'style=']) assert.ok(!r.out.includes(secret), `JSON output leaks "${secret}"`)
})

test('the config decides what is checked: include, exclude, extensions, and the app\'s own restrictions', () => {
  const dir = app(
    { 'web/Ok.tsx': CLEAN, 'web/theme.scss': ':root { --acme-ink: #101010; }', 'web/notes.md': '#ff00aa', 'src/Bad.tsx': DIRTY, 'web/Tabs.tsx': `import { Tabs } from '@carbon/react'\nexport const T = () => <Tabs />\n` },
    { pack: 'pack', include: ['web'], exclude: ['web/theme.scss'], restricted: [{ name: 'Tabs', reason: 'We use the step rail.', instead: 'SideNav' }] },
  )
  const r = JSON.parse(run(['check', '--json'], dir).out)
  assert.equal(r.files, 2) // web/Ok.tsx and web/Tabs.tsx: not the excluded theme, not the .md, not src/
  assert.deepEqual(r.findings.map((f: { file: string; rule: string }) => `${f.file} ${f.rule}`), ['web/Tabs.tsx component-restricted'])
  // Paths on the command line replace "include"
  assert.equal(JSON.parse(run(['check', 'src', '--json'], dir).out).failed, 1)
  // Extensions narrow it further
  writeFileSync(join(dir, 'design-rules.config.json'), JSON.stringify({ pack: 'pack', include: ['web'], extensions: ['.scss'] }))
  assert.equal(JSON.parse(run(['check', '--json'], dir).out).files, 1)
})

test('a pack that is missing, edited by hand, or not named is refused with exit code 2, and nothing is checked', () => {
  const none = app({ 'src/Ok.tsx': CLEAN }, null)
  const r = run(['check'], none)
  assert.equal(r.code, 2)
  assert.match(r.out, /no rule pack/)

  const dir = app({ 'src/Ok.tsx': CLEAN })
  writeFileSync(join(dir, 'pack', 'components.json'), JSON.stringify({ allowed: [{ name: 'Anything' }] }))
  const tampered = run(['check', '--json'], dir)
  assert.equal(tampered.code, 2)
  assert.deepEqual(JSON.parse(tampered.out), { error: ['components.json has changed since the pack was made (checksum differs)'] })
  assert.equal(run(['check', '--pack', 'nowhere'], dir).code, 2)
})

test('pack verifies and describes the pack', () => {
  const dir = app({})
  const r = run(['pack'], dir)
  assert.equal(r.code, 0)
  assert.match(r.out, /3 files, 0 patterns, verified\nFrom acme\/design @ abc1234/)
  const j = JSON.parse(run(['pack', '--json'], dir).out)
  assert.equal(j.pack.version, '2.0.0')
  assert.equal(j.files, 3)
})

test('tokens and contrast check the stylesheet against the pack, from the config or an argument', () => {
  const good = ':root { --acme-ink: #101010; --acme-paper: #ffffff; }'
  const dir = app({ 'src/theme.scss': good, 'src/bad.scss': ':root { --acme-ink: #cccccc; --acme-paper: #ffffff; --acme-extra: #ff0000; }' }, { pack: 'pack', theme: 'src/theme.scss' })
  assert.equal(run(['tokens'], dir).code, 0)
  assert.match(run(['contrast'], dir).out, /1 of 1 pairs pass/)

  const tokens = run(['tokens', 'src/bad.scss', '--json'], dir)
  assert.equal(tokens.code, 1)
  const t = JSON.parse(tokens.out)
  assert.equal(t.file, 'src/bad.scss')
  assert.ok(t.problems.some((p: string) => p.includes('--acme-extra is defined in theme.scss but is not in the registry: add it to acme.color')))
  const contrast = run(['contrast', 'src/bad.scss'], dir)
  assert.equal(contrast.code, 1)
  assert.match(contrast.out, /--acme-ink on --acme-paper: 1\.61:1, needs 4\.5:1 \(body text\)/)

  const noTheme = app({}, { pack: 'pack' })
  assert.equal(run(['tokens'], noTheme).code, 2)
})

test('bad arguments are usage errors (exit 2), and --help is not', () => {
  const dir = app({ 'src/Ok.tsx': CLEAN })
  assert.equal(run([], dir).code, 2)
  assert.equal(run(['--help'], dir).code, 0)
  assert.match(run(['frobnicate'], dir).out, /unknown command "frobnicate"/)
  assert.match(run(['check', '--strict'], dir).out, /unknown option --strict/)
  assert.match(run(['check', '--pack'], dir).out, /--pack needs a value/)
  assert.match(run(['check', 'missing'], dir).out, /does not exist/)
})

test('counts: "Found N" rules count matches, the rest count lines', () => {
  assert.equal(countOf({ rule: 'x', message: 'Found 7 inline hex color(s)', lines: [1, 2] }), 7)
  assert.equal(countOf({ rule: 'x', message: 'Imported Foo, Bar from', lines: [3, 9] }), 2)
  assert.equal(countOf({ rule: 'x', message: 'no lines' }), 1)
})

test('the design-rules command prints and exits with the same codes, on the real registry built as a pack', () => {
  const dir = app({ 'src/Bad.tsx': DIRTY }, { pack: 'pack' }, {
    'profile.json': registry('profile.json'), 'components.json': registry('components.json'), 'tokens.json': registry('tokens.json'),
  })
  const bin = new URL('../src/bin.ts', import.meta.url).pathname
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', bin, 'check'], { cwd: dir, encoding: 'utf8' })
  assert.equal(r.status, 1)
  assert.match(r.stdout, /FAIL {2}src\/Bad\.tsx/)
  const usage = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', bin, 'nope'], { cwd: dir, encoding: 'utf8' })
  assert.equal(usage.status, 2)
  assert.match(usage.stderr, /unknown command/)
})

test('import writes a results file from token files, a package and a folder, with no pack, and exits 1 while it has problems', () => {
  const dir = mkdtempSync(join(tmpdir(), 'design-rules-import-'))
  writeFileSync(join(dir, 'tokens.css'), readFileSync(repo('starters/shadcn/src/styles/tokens.css'), 'utf8'))
  let r = run(['import', '--tokens', 'tokens.css', '--folder', repo('starters/shadcn/src/components/ui'), '--import-base', '@/components/ui'], dir)
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /Recognised as the shadcn\/ui starter/)
  assert.match(r.out, /Chart colours: every check that blocks a release passes\n/, 'the starter\'s chart colours pass with nothing to note')
  // shadcn's own five chart colours, as it ships them: the import still writes the file, and says what Harmonic will refuse to release.
  writeFileSync(join(dir, 'shadcn.css'), ':root { --background: #ffffff; --foreground: #0a0a0a; --chart-1: #f54900; --chart-2: #009689; --chart-3: #104e64; --chart-4: #ffb900; --chart-5: #fe9a00; }')
  const defaults = run(['import', '--tokens', 'shadcn.css', '--out', 'defaults.json', '--json'], dir)
  assert.equal(defaults.code, 0)
  assert.deepEqual(JSON.parse(defaults.out).chartColours.errors, ['series-contrast', 'series-cvd', 'series-normal'])
  const file = JSON.parse(readFileSync(join(dir, 'harmonic-import.json'), 'utf8'))
  assert.equal(file.harmonicImport, 1)
  assert.equal(file.system, 'shadcn')
  assert.deepEqual(file.tokens.files, ['tokens.css'])

  r = run(['import', '--package', repo('packages/rules/test/fixtures/ui-package'), '--out', 'pkg.json', '--json'], dir)
  const summary = JSON.parse(r.out)
  assert.equal(summary.file, 'pkg.json')
  assert.equal(summary.tokens, null)
  assert.ok(summary.components[0].count > 0)

  writeFileSync(join(dir, 'tailwind.config.js'), 'module.exports = { theme: {} }\n')
  r = run(['import', '--tokens', 'tailwind.config.js', '--map', 'primary=--brand'], dir)
  assert.equal(r.code, 1, 'a Tailwind v3 config and a missing mapped token are problems to fix')
  assert.match(r.out, /Fix before uploading/)
})

test('import refuses what it cannot read as usage errors (exit 2)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'design-rules-import-'))
  assert.equal(run(['import'], dir).code, 2)
  assert.equal(run(['import', '--folder', '.'], dir).code, 2, '--folder needs --import-base')
  assert.equal(run(['import', '--tokens', 'missing.css'], dir).code, 2)
  assert.equal(run(['import', '--package', 'not-installed'], dir).code, 2)
  assert.equal(run(['import', '--tokens', 'x.css', '--set', 'radius'], dir).code, 2)
})

// Rule modes (Harmonic step 3): off is not checked, warn is reported and passes, enforce fails. 'error' is the older word for enforce.
const withProfile = (extra: Record<string, unknown>) => ({ ...acmePack(), 'profile.json': JSON.stringify({ ...ACME_PROFILE, ...extra }) })

test('a warned rule is reported and the check still passes; an enforced one fails it', () => {
  const warnAll = app({ 'src/Bad.tsx': DIRTY }, { pack: 'pack' }, withProfile({ defaultMode: 'warn' }))
  const w = run(['check'], warnAll)
  assert.equal(w.code, 0, w.out)
  assert.match(w.out, /WARN {2}src\/Bad\.tsx/)
  assert.match(w.out, /\(warn\) no-inline-hex-colors/)
  assert.match(w.out, /1 of 1 files pass \(1 with warnings only\)/)

  const oneEnforced = app({ 'src/Bad.tsx': DIRTY }, { pack: 'pack' }, withProfile({ defaultMode: 'warn', rules: { 'no-inline-hex-colors': 'enforce' } }))
  const e = run(['check', '--json'], oneEnforced)
  assert.equal(e.code, 1)
  const out = JSON.parse(e.out)
  assert.equal(out.failed, 1)
  assert.equal(out.modes['no-inline-hex-colors'], 'enforce')
  assert.equal(out.modes['no-inline-style'], 'warn')
  assert.ok(out.findings.every((f: any) => f.mode === (f.rule === 'no-inline-hex-colors' ? 'enforce' : 'warn')))

  const legacy = app({ 'src/Bad.tsx': DIRTY }, { pack: 'pack' }, withProfile({ defaultMode: 'warn', rules: { 'no-inline-style': 'error' } }))
  assert.equal(run(['check'], legacy).code, 1, "'error' still means enforce")

  // There is no Off (2026-12-18): an old "off" in a pack is read as the rule's own flag, so the rule still counts.
  const off = app({ 'src/Bad.tsx': DIRTY }, { pack: 'pack' }, withProfile({ rules: { 'no-inline-hex-colors': 'off', 'no-inline-style': 'off', 'no-raw-px': 'off' } }))
  const o = run(['check'], off)
  assert.equal(o.code, 1, o.out)
  assert.match(o.out, /no-inline-hex-colors/)
  // A team can only tighten: a warn for a rule that blocks changes nothing.
  const loosened = app({ 'src/Bad.tsx': `export const Bad = () => <img src="a.png" />\n` }, { pack: 'pack' }, withProfile({ defaultMode: 'warn', rules: { 'image-alt': 'warn', 'a11y-missing-alt': 'warn' } }))
  assert.equal(run(['check'], loosened).code, 1, 'an accessibility rule cannot be loosened')
})

test('a pack whose profile names a mode that does not exist is refused, not read as the default', () => {
  const dir = app({ 'src/Ok.tsx': CLEAN }, { pack: 'pack' }, withProfile({ rules: { 'no-raw-px': 'warning' } }))
  const r = run(['check'], dir)
  assert.equal(r.code, 2)
  assert.match(r.out, /rule no-raw-px has mode "warning", not one of off, warn, enforce/)
  const bad = app({ 'src/Ok.tsx': CLEAN }, { pack: 'pack' }, withProfile({ defaultMode: 'enforced' }))
  assert.match(run(['check'], bad).out, /defaultMode "enforced"/)
})
