// The Tailwind + shadcn starter (starters/shadcn): its tokens come in whole, its registry agrees with its stylesheet, its allowlist is
// exactly what its component folder holds, it builds into a pack, and the source rules read its one import path.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CATEGORICAL, checkChartColours, checkContrast, checkTokens, importTokens, validatePage } from '@higherwave/design-rules'
import { compareWithAllowlist, readFolderInventory } from '@higherwave/design-rules/inventory'
import { optionsFromPack, readPack, registryFiles, writePack } from '@higherwave/design-rules/pack'

const starter = new URL('../../../starters/shadcn/', import.meta.url).pathname
const read = (p: string) => readFileSync(join(starter, p), 'utf8')
const json = (p: string) => JSON.parse(read(p))
const ui = join(starter, 'src/components/ui')

test('the starter tokens import whole: every colour, the font, the corners, the spacing and the base size are found', () => {
  const r = importTokens([{ name: 'tokens.css', text: read('src/styles/tokens.css') }])
  assert.deepEqual(r.problems, [])
  const how = Object.fromEntries(Object.entries(r.core).map(([k, v]) => [k, v.how]))
  for (const [id, h] of Object.entries(how)) assert.equal(h, ['density', 'type-scale'].includes(id) ? 'default' : 'found', id)
  assert.equal(r.core.radius.value, '10px')
  assert.equal(r.core['spacing-base'].value, '4')
  assert.match(r.core['font-sans'].value, /^ui-sans-serif/)
})

test('the starter registry agrees with its stylesheet, and every contrast pair passes in both themes (shadcn\'s three gaps are fixed)', () => {
  const profile = json('registry/profile.json')
  const tokens = json('registry/tokens.json')
  const css = read('src/styles/tokens.css')
  assert.deepEqual(checkTokens(css, tokens, profile).problems, [])
  const c = checkContrast(css, tokens, profile)
  assert.deepEqual(c.problems, [])
  assert.deepEqual(c.known, [])
  assert.equal(c.passing, c.total)
  const dark = checkContrast(read('src/styles/tokens-dark.css'), tokens, profile)
  assert.deepEqual(dark.problems, [])
  assert.equal(dark.passing, dark.total)
})

test('the dark theme defines the same tokens as the light one', () => {
  const names = (css: string) => [...css.matchAll(/(--[a-z-]+)\s*:/g)].map((m) => m[1]).sort()
  const light = names(read('src/styles/tokens.css')).filter((n) => !['--font-sans', '--radius', '--spacing', '--text-base'].includes(n))
  assert.deepEqual(names(read('src/styles/tokens-dark.css')), light)
})

test('the allowlist is exactly the components the folder holds, and the barrel exports every file', () => {
  const inv = readFolderInventory(ui, '@/components/ui')
  assert.deepEqual(inv.problems, [])
  const allowed = json('registry/components.json').allowed as { name: string; import: string }[]
  assert.deepEqual(compareWithAllowlist(inv, allowed), { missing: [], notListed: [] })
  assert.ok(allowed.every((a) => a.import === '@/components/ui'))
  const barrel = read('src/components/ui/index.ts')
  for (const f of readdirSync(ui).filter((f) => f.endsWith('.tsx'))) assert.ok(barrel.includes(`export * from "./${f.replace(/\.tsx$/, '')}"`), f)
})

test('the component sources use only the starter\'s dependencies', () => {
  const deps = new Set(['react', 'radix-ui', 'class-variance-authority', 'lucide-react', 'recharts', '@/lib/utils', './button'])
  for (const f of readdirSync(ui).filter((f) => f.endsWith('.tsx'))) {
    for (const m of read(`src/components/ui/${f}`).matchAll(/from "([^"]+)"/g)) assert.ok(deps.has(m[1]), `${f} imports ${m[1]}`)
  }
  const pkg = json('package.json')
  for (const d of ['react', 'radix-ui', 'class-variance-authority', 'lucide-react', 'recharts', 'clsx', 'tailwind-merge', 'tailwindcss', 'tw-animate-css']) assert.ok(pkg.dependencies[d] ?? pkg.devDependencies?.[d], d)
})

test('the starter builds into a pack, and the source rules read its one import path', () => {
  const dir = mkdtempSync(join(tmpdir(), 'starter-pack-'))
  try {
    writePack(dir, registryFiles(join(starter, 'registry')), { name: 'shadcn-starter', version: '0.1.0' })
    const options = optionsFromPack(readPack(dir))
    assert.equal(options.importFrom, '@/components/ui')
    const page = (imports: string) => `${imports}\nexport function P() { return <Card><Button>Save</Button></Card> }\n`
    assert.deepEqual(validatePage(page(`import { Button, Card } from '@/components/ui'`), options).violations, [])
    const rules = (src: string) => validatePage(src, options).violations.map((v) => v.rule)
    assert.deepEqual(rules(page(`import { Button } from '@/components/ui/button'\nimport { Card } from '@/components/ui'`)), ['no-whole-library-import'])
    assert.deepEqual(rules(page(`import { Button, Card, Calendar } from '@/components/ui'`)), ['component-not-in-allowlist'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the starter\'s chart colours pass every chart check, errors and warnings, in both themes, in the same series order', () => {
  // The dark file's block is read as the page's own theme, so its values are judged against its own (dark) background.
  const themeValues = (file: string) => {
    const r = importTokens([{ name: file, text: read(`src/styles/${file}`).replace(/\.dark\s*\{/, ':root {') }])
    assert.ok(CATEGORICAL.every((id) => r.core[id].how === 'found'), `${file} defines all eight series`)
    return Object.fromEntries(Object.entries(r.core).map(([id, v]) => [id, v.value]))
  }
  for (const file of ['tokens.css', 'tokens-dark.css']) {
    const failing = checkChartColours(themeValues(file)).filter((c) => !c.pass)
    assert.deepEqual(failing.map((c) => `${c.label}: ${c.detail}`), [], file)
  }
})
