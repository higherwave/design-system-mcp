// Token import: Carbon (DTCG), shadcn (Tailwind v4 CSS) and Signal Flow (SCSS plus the file that points Carbon's names at it) each come in
// complete, with no problems and no hand fixes; and the readers' edges: colour forms, aliases, cycles, a mapped token, refused JavaScript.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { CHART_TOKENS, CORE_TOKENS, checkChartColours, detectFormat, importTokens, parseColor, flatten, type TokenImport } from '@higherwave/design-rules'

const fixture = (name: string) => ({ name, text: readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8') })
// The page, type and shape tokens; chart colours are tested on their own below.
const values = (r: TokenImport) => Object.fromEntries(Object.entries(r.core).filter(([k]) => !CHART_TOKENS.includes(k)).map(([k, v]) => [k, v.value]))
const how = (r: TokenImport) => Object.fromEntries(Object.entries(r.core).map(([k, v]) => [k, v.how]))
// The page colours: chart colours are optional in a system (Signal Flow has none yet) and are tested on their own.
const COLORS = CORE_TOKENS.filter((t) => t.type === 'color' && !CHART_TOKENS.includes(t.id)).map((t) => t.id)

test('Carbon, as DTCG: every colour from Carbon\'s own names, nothing to fix', () => {
  const r = importTokens([fixture('carbon-white.tokens.json')])
  assert.deepEqual(r.formats, ['dtcg'])
  assert.deepEqual(r.problems, [])
  assert.deepEqual(values(r), {
    background: '#ffffff', foreground: '#161616', primary: '#0f62fe', 'primary-foreground': '#ffffff', secondary: '#f4f4f4', 'secondary-foreground': '#161616',
    muted: '#f4f4f4', 'muted-foreground': '#525252', accent: '#e8e8e8', 'accent-foreground': '#161616', destructive: '#da1e28', 'destructive-foreground': '#ffffff',
    border: '#c6c6c6', 'input-border': '#8d8d8d', ring: '#0f62fe', link: '#0f62fe',
    'font-sans': "'IBM Plex Sans', system-ui, -apple-system, BlinkMacSystemFont, '.SFNSText-Regular', sans-serif",
    radius: '8px', density: 'comfortable', 'font-size-base': '16', 'type-scale': '1.2', 'spacing-base': '4',
  })
  assert.equal(r.core.primary.from, '--color-interactive')
  assert.equal(r.core.radius.how, 'default', 'Carbon has no radius token: the default is used, and said so')
  assert.ok(r.notes.some((n) => n.startsWith("Not in these files, so Harmonic's defaults are used: radius")))
})

test('shadcn, as Tailwind v4 CSS: OKLCH colours converted, the dark theme read apart', () => {
  const r = importTokens([fixture('shadcn-neutral.css')])
  assert.deepEqual(r.formats, ['tailwind'])
  assert.deepEqual(r.problems, [])
  // These are Tailwind's neutral palette (950, 900, 100, 500, 200, 400) and red-600: the OKLCH conversion lands on them exactly.
  assert.deepEqual(values(r), {
    background: '#ffffff', foreground: '#0a0a0a', primary: '#171717', 'primary-foreground': '#fafafa', secondary: '#f5f5f5', 'secondary-foreground': '#171717',
    muted: '#f5f5f5', 'muted-foreground': '#737373', accent: '#f5f5f5', 'accent-foreground': '#171717', destructive: '#e7000b', 'destructive-foreground': '#fafafa',
    border: '#e5e5e5', 'input-border': '#e5e5e5', ring: '#a1a1a1', link: '#171717',
    'font-sans': 'Inter, system-ui, sans-serif', radius: '10px', density: 'comfortable', 'font-size-base': '16', 'type-scale': '1.2', 'spacing-base': '4',
  })
  // The .dark block is read as the dark theme, and the light values stay as they were.
  assert.ok(Object.keys(r.dark).length > 5, 'the .dark block gives dark colours')
  assert.equal(r.dark.background.value, '#0a0a0a')
  assert.ok(r.notes.some((n) => n.startsWith('Dark theme: ')))
  const light = importTokens([{ name: 'a.css', text: ':root { --background: #ffffff; --primary: #112233; }' }])
  assert.deepEqual(light.dark, {}, 'no dark block, no dark theme')
  const media = importTokens([{ name: 'b.css', text: ':root { --background: #ffffff; } @media (prefers-color-scheme: dark) { :root { --background: #101010; } }' }])
  assert.equal(media.core.background.value, '#ffffff', 'a dark media query never changes the light theme')
  assert.equal(media.dark.background.value, '#101010')
})

test('Signal Flow, its stylesheet plus the file that points Carbon\'s names at it: complete with no mapping declared', (t) => {
  const app = process.env.APP_ROOT ?? new URL('../../../../apptest1', import.meta.url).pathname
  if (!existsSync(`${app}/src/theme.scss`)) return t.skip('Signal Flow is not checked out beside this repo (set APP_ROOT)')
  const r = importTokens([{ name: 'theme.scss', text: readFileSync(`${app}/src/theme.scss`, 'utf8') }, { name: '_repoints.scss', text: readFileSync(`${app}/src/_repoints.scss`, 'utf8') }])
  assert.deepEqual(r.problems, [])
  for (const id of COLORS) assert.notEqual(r.core[id].how, 'default', `${id} comes from Signal Flow, not the default`)
  assert.equal(r.core.background.from, '--cds-background')
  // Signal Flow's --at-muted is a text colour; taking it as the muted SURFACE would make text unreadable, so the next candidate is used.
  assert.notEqual(r.core.muted.from, '--at-muted')
  assert.ok(r.notes.some((n) => n.startsWith('--at-muted was not taken as muted')))
})

test('colours: hex, rgb(), hsl(), a bare HSL triple and oklch() all come out as #rrggbb; translucent ones are laid over the backdrop', () => {
  assert.deepEqual(parseColor('#ABC'), { hex: '#aabbcc', alpha: 1 })
  assert.equal(parseColor('#11223380')?.alpha.toFixed(2), '0.50')
  assert.equal(parseColor('rgb(255 0 0)')?.hex, '#ff0000')
  assert.equal(parseColor('rgba(0, 0, 255, 0.5)')?.alpha, 0.5)
  assert.equal(parseColor('rgb(100% 50% 0%)')?.hex, '#ff8000')
  assert.equal(parseColor('hsl(0 100% 50%)')?.hex, '#ff0000')
  assert.equal(parseColor('222.2 84% 4.9%')?.hex, '#020817', 'shadcn v3 stored colours as bare HSL channels')
  assert.equal(parseColor('oklch(0.577 0.245 27.325)')?.hex, '#e7000b')
  assert.equal(parseColor('oklch(1 0 0 / 10%)')?.alpha, 0.1)
  assert.equal(parseColor('white')?.hex, '#ffffff')
  for (const no of ['var(--x)', '0 0 0 1px #000', 'color-mix(in srgb, red, blue)', '12px', '']) assert.equal(parseColor(no), null, no)
  assert.equal(flatten({ hex: '#000000', alpha: 0.5 }), '#808080')
  assert.equal(flatten({ hex: '#123456', alpha: 1 }), '#123456')
})

test('DTCG: groups nest, $type is inherited, aliases are followed, and the 2025 colour object is read', () => {
  const r = importTokens([{ name: 'tokens.json', text: JSON.stringify({
    brand: { $type: 'color', blue: { $value: { colorSpace: 'srgb', components: [0, 0.4, 1], hex: '#0066ff' } } },
    color: { primary: { $value: '{brand.blue}' }, background: { $value: '#fafafa' }, foreground: { $value: '#111111' } },
    radius: { $type: 'dimension', $value: { value: 6, unit: 'px' } },
  }) }])
  assert.deepEqual(r.problems, [])
  assert.equal(r.core.primary.value, '#0066ff')
  assert.equal(r.core.radius.value, '6px')
})

test('the owner can name the token for a core role; a name that is not there is a problem, not a silent default', () => {
  const css = { name: 'brand.css', text: ':root { --brand-ink: #222222; --brand-paper: #fefefe; --brand-go: #0a7d38; }' }
  const r = importTokens([css], { map: { primary: '--brand-go', background: 'brand-paper', foreground: '--brand-ink', ring: '--brand-glow' } })
  assert.equal(r.core.primary.how, 'mapped')
  assert.equal(r.core.primary.value, '#0a7d38')
  assert.equal(r.core.background.value, '#fefefe')
  assert.deepEqual(r.problems, ['ring is mapped to --brand-glow, which the files do not define'])
})

test('a token that refers back to itself is a problem; a var() fallback is used when the target is missing', () => {
  const r = importTokens([{ name: 'a.css', text: ':root { --primary: var(--accent); --accent: var(--primary); --ring: var(--nowhere, #ff0000); }' }])
  assert.ok(r.problems.some((p) => p.includes('refers back to itself')), r.problems.join('\n'))
  assert.equal(r.core.ring.value, '#ff0000')
})

test('lengths in rem become px, and a value outside Harmonic\'s range is brought inside it, with a note', () => {
  const r = importTokens([{ name: 'a.css', text: ':root { --radius: 2rem; --spacing: 0.25rem; --text-base: 0.875rem; }' }])
  assert.equal(r.core.radius.value, '16px')
  assert.ok(r.notes.some((n) => n.startsWith('radius: 32px is above the range')))
  assert.equal(r.core['spacing-base'].value, '4')
  assert.equal(r.core['font-size-base'].value, '14')
})

test('a Tailwind v3 config is JavaScript: refused with the way to read it on the team\'s machine, never run', () => {
  const f = detectFormat({ name: 'tailwind.config.js', text: 'module.exports = { theme: {} }' })
  assert.equal(typeof f, 'object')
  assert.match((f as { problem: string }).problem, /never runs a team's code/)
  const r = importTokens([{ name: 'tailwind.config.ts', text: 'export default {}' }])
  assert.equal(r.problems.length, 1)
  assert.equal(r.read, 0)
  assert.deepEqual(how(r).primary, 'default')
})

test('the core tokens match the hosted app\'s list (Signal Flow\'s server/timbre-core.ts), when it is checked out beside this repo', async (t) => {
  const app = process.env.APP_ROOT ?? new URL('../../../../apptest1', import.meta.url).pathname
  if (!existsSync(`${app}/server/timbre-core.ts`)) return t.skip('Signal Flow is not checked out beside this repo (set APP_ROOT)')
  const { CORE_ITEMS } = await import(`${app}/server/timbre-core.ts`)
  const theirs = CORE_ITEMS.map((i: Record<string, unknown>) => ({ id: i.id, type: i.type, default: i.default, min: i.min, max: i.max, unit: i.unit, options: i.options }))
  const ours = CORE_TOKENS.map((t) => ({ id: t.id, type: t.type, default: t.default, min: t.min, max: t.max, unit: t.unit, options: t.options }))
  assert.deepEqual(ours, theirs)
})

test('a value the owner states: Carbon\'s square corners, set rather than defaulted; a bad value or an unknown name is a problem', () => {
  const r = importTokens([fixture('carbon-white.tokens.json')], { set: { radius: '0' } })
  assert.deepEqual(r.problems, [])
  assert.deepEqual(r.core.radius, { value: '0px', how: 'set', from: null })
  assert.ok(!r.notes.some((n) => n.includes('defaults are used: radius')))
  const bad = importTokens([fixture('carbon-white.tokens.json')], { set: { radius: 'square' }, map: { corner: '--radius' } })
  assert.deepEqual(bad.problems, ['map names corner, which is not a core token', 'radius is set to "square", which is not a length'])
  assert.equal(bad.core.radius.how, 'default')
})

test('chart colours: shadcn\'s --chart-N names and status words are found, the rest keep the core value and say so', () => {
  const r = importTokens([{ name: 'tokens.css', text: ':root { --background: #ffffff; --foreground: #0a0a0a; --chart-1: #2563eb; --chart-2: #ea580c; --chart-3: #db2777; --success: #15803d; --destructive: #dc2626; }' }])
  assert.deepEqual([r.core['chart-1'], r.core['chart-3']].map((v) => [v.value, v.how, v.from]), [['#2563eb', 'found', '--chart-1'], ['#db2777', 'found', '--chart-3']])
  assert.deepEqual([r.core['status-good'].from, r.core['status-bad'].how, r.core['status-bad'].from], ['--success', 'derived', 'destructive'])
  assert.equal(r.core['chart-4'].how, 'default')
  assert.ok(r.notes.some((n) => n.includes('chart-4')), 'the defaults are named')
})

test('chart colours: shadcn\'s own five are caught (two under 3:1, two that look alike), and the core defaults release with warnings only', () => {
  const shadcn = { background: '#ffffff', 'chart-1': '#f54900', 'chart-2': '#009689', 'chart-3': '#104e64', 'chart-4': '#ffb900', 'chart-5': '#fe9a00' }
  const failing = checkChartColours(shadcn).filter((c) => !c.pass && c.level === 'error').map((c) => c.id)
  assert.deepEqual(failing, ['series-contrast', 'series-cvd', 'series-normal'])
  const core = Object.fromEntries(CORE_TOKENS.map((t) => [t.id, t.default]))
  const checks = checkChartColours(core)
  assert.deepEqual(checks.filter((c) => !c.pass && c.level === 'error'), [])
  assert.deepEqual(checks.filter((c) => !c.pass).map((c) => c.id), ['series-cvd-target', 'series-lightness', 'series-chroma', 'status-cvd'])
})

test('the import file carries the dark theme and reads it strictly', async () => {
  const { buildImportFile, readImportFile } = await import('../src/importFile.ts')
  const result = importTokens([{ name: 'b.css', text: ':root { --background: #ffffff; } .dark { --background: #101010; }' }])
  const file = buildImportFile({ tokens: { files: ['b.css'], result } })
  assert.equal(file.tokens?.dark?.background.value, '#101010')
  const back = readImportFile(JSON.parse(JSON.stringify(file)))
  assert.equal(back.file?.tokens?.dark?.background.value, '#101010')
  const bad = JSON.parse(JSON.stringify(file))
  bad.tokens.dark.nonsense = { value: '#000000', how: 'found', from: null }
  assert.equal(readImportFile(bad).file, null)
})
